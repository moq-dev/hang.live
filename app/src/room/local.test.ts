import { afterEach, beforeEach, expect, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import * as Moq from "@moq/net";
import Settings from "../settings";
import { Local } from "./local";

// A capture track whose OS or hardware mute the test flips.
class Track extends EventTarget {
	muted = false;
	readyState = "live";
	readonly kind: "audio" | "video";
	readonly deviceId: string;
	constructor(kind: "audio" | "video", deviceId: string) {
		super();
		this.kind = kind;
		this.deviceId = deviceId;
	}
	getSettings = () => ({ deviceId: this.deviceId });
	getConstraints = () => ({});
	stop() {
		this.readyState = "ended";
	}
	mute(muted: boolean) {
		this.muted = muted;
		this.dispatchEvent(new Event(muted ? "mute" : "unmute"));
	}
}

// An audio graph that never starts, as before the page's first gesture: only the capture matters here.
Object.assign(globalThis, {
	AudioContext: class extends EventTarget {
		state = "suspended";
		audioWorklet = { addModule: async () => {} };
		async resume() {}
		async close() {}
	},
	MediaStream: class {},
	MediaStreamAudioSourceNode: class {
		disconnect() {}
	},
});

type Input = Pick<MediaDeviceInfo, "deviceId" | "groupId" | "kind" | "label">;
const input = (kind: "audio" | "video", id: string): Input => ({
	kind: `${kind}input`,
	deviceId: id,
	groupId: `${id}-group`,
	label: id,
});
// Chromium lists the OS default a second time, under an alias in the same group.
const alias = (id: string): Input => ({ ...input("audio", id), deviceId: "default" });

let clock: Manual;
let installed: Clock.Installed;
let connection: Moq.Connection;
let local: Local;
let devices: Input[];
// Every track captured, in order.
let tracks: Track[];
// Whether the next captures start out muted.
let muted: boolean;
let original: PropertyDescriptor | undefined;
const settle = () => clock.advance(Clock.Duration.ZERO);

beforeEach(() => {
	clock = new Manual();
	installed = clock.install();
	devices = [];
	tracks = [];
	muted = false;
	original = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: Object.assign(new EventTarget(), {
			enumerateDevices: async () => devices,
			getUserMedia: async ({
				audio,
				video,
			}: {
				audio?: MediaTrackConstraints;
				video?: MediaTrackConstraints;
			}) => {
				const kind = audio ? "audio" : "video";
				const id = (audio ?? video)?.deviceId as ConstrainDOMStringParameters | undefined;
				const track = new Track(kind, (id?.exact as string) ?? "browser-choice");
				track.muted = muted;
				tracks.push(track);
				const only = (match: string) => (match === kind ? [track] : []);
				return {
					getTracks: () => [track],
					getAudioTracks: () => only("audio"),
					getVideoTracks: () => only("video"),
				};
			},
		}),
	});
	connection = new Moq.Connection();
	local = new Local({ connection, identity: Moq.Path.from("me") });
});

afterEach(() => {
	for (const setting of [Settings.camera, Settings.microphone]) {
		setting.enabled.set(false);
		setting.device.set(undefined);
	}
	local.close();
	connection.close();
	installed.close();
	if (original) Object.defineProperty(navigator, "mediaDevices", original);
	else Reflect.deleteProperty(navigator, "mediaDevices");
});

async function plug(...next: Input[]) {
	devices = next;
	navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
	await settle();
}

for (const kind of ["camera", "microphone"] as const) {
	test(`an OS or hardware mute of the live ${kind} shows until it lifts or capture stops`, async () => {
		const state = kind === "camera" ? local.cameraMuted : local.microphoneMuted;
		const other = kind === "camera" ? local.microphoneMuted : local.cameraMuted;
		const { enabled } = Settings[kind];
		enabled.set(true);
		await settle();
		const [track] = tracks;
		if (!track) throw new Error("nothing captured");
		expect(state.peek()).toBe(false);

		track.mute(true);
		await settle();
		expect(state.peek()).toBe(true);
		expect(other.peek()).toBe(false);
		track.mute(false);
		await settle();
		expect(state.peek()).toBe(false);

		track.mute(true);
		await settle();
		enabled.set(false);
		await settle();
		expect(state.peek()).toBe(false);
		// The old track no longer counts.
		track.mute(true);
		await settle();
		expect(state.peek()).toBe(false);

		// A shutter already closed when capture starts sends no event.
		muted = true;
		enabled.set(true);
		await settle();
		expect(state.peek()).toBe(true);
	});
}

test("an unplugged saved microphone falls back to the OS default, and returns once replugged", async () => {
	Settings.microphone.device.set("headset");
	Settings.microphone.enabled.set(true);
	await plug(alias("built-in"), input("audio", "built-in"), input("audio", "headset"));
	const { out, preferred } = local.microphone.device;
	expect(out.active.peek()).toBe("headset");

	await plug(alias("built-in"), input("audio", "built-in"));
	expect(preferred.peek()).toBe("built-in");
	expect(out.active.peek()).toBe("built-in");
	expect(Settings.microphone.device.peek()).toBe("headset");

	await plug(alias("built-in"), input("audio", "built-in"), input("audio", "headset"));
	expect(out.active.peek()).toBe("headset");
});

test("a saved microphone stays preferred until the devices are known", async () => {
	// A browser hides every id until permission is granted.
	await plug({ ...input("audio", ""), label: "" });
	Settings.microphone.device.set("headset");
	await settle();
	expect(local.microphone.device.out.available.peek()).toBeUndefined();
	expect(local.microphone.device.preferred.peek()).toBe("headset");
});

import { afterEach, beforeEach, expect, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import type { Source } from "@moq/publish";
import { Signal } from "@moq/signals";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { Camera, Microphone, Screen } from "./controls";
import type { Local } from "./room/local";
import Settings from "./settings";

let clock: Manual;
let installed: Clock.Installed;
let dispose: (() => void) | undefined;

beforeEach(() => {
	clock = new Manual();
	installed = clock.install();
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: { getDisplayMedia: () => {} },
	});
});
afterEach(() => {
	dispose?.();
	dispose = undefined;
	document.body.replaceChildren();
	Settings.microphone.device.set(undefined);
	installed.close();
	Reflect.deleteProperty(navigator, "mediaDevices");
	Reflect.deleteProperty(navigator, "userActivation");
});

const wait = (millis: number) => clock.advance(Clock.Duration.millis(millis));
const devices = (...ids: string[]) => ids.map((deviceId) => ({ deviceId, label: deviceId }) as MediaDeviceInfo);

// The state of one capture, as `@moq/publish` reports it.
function capture() {
	return {
		out: {
			state: new Signal<Source.State>({ kind: "off" }),
			source: new Signal<Source.Media | undefined>(undefined),
		},
		device: {
			out: {
				available: new Signal<MediaDeviceInfo[] | undefined>(undefined),
				requested: new Signal<string | undefined>(undefined),
				active: new Signal<string | undefined>(undefined),
			},
			preferred: new Signal<string | undefined>(undefined),
		},
		retry() {},
	};
}

// Only what the controls read of our own capture.
function fake() {
	return {
		microphone: capture(),
		webcam: capture(),
		screen: capture(),
		camera: { audio: { root: new Signal<AudioNode | undefined>(undefined) } },
		core: {
			microphone: { enabled: new Signal(false) },
			camera: { enabled: new Signal(false) },
			screen: { enabled: new Signal(false) },
		},
	};
}

function show(control: (props: { local: Local }) => JSX.Element, local: ReturnType<typeof fake>) {
	dispose = render(() => control({ local: local as unknown as Local }), document.body);
}

const text = () => document.body.textContent ?? "";
const button = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

test("plugging in the first camera and unplugging the second are both announced", async () => {
	const local = fake();
	const { available } = local.webcam.device.out;
	show(Camera, local);

	// Learning the devices, as once permission is granted, plugs nothing in.
	available.set(devices("a"));
	await wait(0);
	expect(text()).not.toContain("detected");

	available.set([]);
	await wait(0);
	expect(text()).toContain("Camera disconnected");
	available.set(devices("a"));
	await wait(0);
	expect(text()).toContain("New camera detected");

	// The device menu goes away with the second camera, but not the news.
	available.set(devices("a", "b"));
	await wait(0);
	expect(button("Camera settings")).not.toBeNull();
	available.set(devices("a"));
	await wait(0);
	expect(button("Camera settings")).toBeNull();
	expect(text()).toContain("Camera disconnected");
});

test("a failed microphone says why in words, and offers a retry only where one could help", async () => {
	const local = fake();
	const { state } = local.microphone.out;
	local.core.microphone.enabled.set(true);
	show(Microphone, local);

	state.set({ kind: "ended", reason: "dismissed" });
	await wait(0);
	expect(text()).toContain("Microphone permission was refused.");
	expect(button("Retry microphone")).not.toBeNull();

	state.set({ kind: "ended", reason: "error", error: new DOMException("", "NotReadableError") });
	await wait(0);
	expect(text()).toContain("Microphone is busy");

	local.microphone.device.out.available.set([]);
	await wait(0);
	expect(text()).toContain("No microphone found.");
	expect(button("Retry microphone")).toBeNull();
});

test("a share that fails says so, and one the user dismissed or stopped does not", async () => {
	const local = fake();
	const { state } = local.screen.out;
	show(Screen, local);

	for (const reason of ["dismissed", "stopped"] as const) {
		state.set({ kind: "ended", reason });
		await wait(0);
		expect(text()).toBe("");
	}

	state.set({ kind: "ended", reason: "error", error: new DOMException("Could not start", "NotReadableError") });
	await wait(0);
	expect(text()).toContain("Screen share could not start. Could not start");

	button("Retry screen share")?.click();
	expect(local.core.screen.enabled.peek()).toBe(true);
	state.set({ kind: "prompting" });
	await wait(0);
	expect(text()).toBe("");
});

// Whether the page was ever pressed, which browsers require before it may start audio.
function pressed(hasBeenActive: boolean) {
	Object.defineProperty(navigator, "userActivation", { configurable: true, value: { hasBeenActive } });
}

test("a microphone waiting on the page's first tap asks for it instead of reading as live", async () => {
	pressed(false);
	const local = fake();
	local.core.microphone.enabled.set(true);
	show(Microphone, local);
	const state = () => button("Toggle microphone")?.dataset.state;

	local.microphone.out.source.set({});
	await wait(900);
	expect(state()).toBe("live");
	await wait(100);
	expect(state()).toBe("suspended");
	expect(text()).toContain("Tap to activate mic");

	local.camera.audio.root.set(silence);
	await wait(0);
	expect(state()).toBe("live");
	expect(text()).not.toContain("Tap to activate mic");
});

test("a slow start asks for no tap, but audio interrupted for good does", async () => {
	pressed(true);
	const local = fake();
	const { root } = local.camera.audio;
	local.core.microphone.enabled.set(true);
	show(Microphone, local);
	const state = () => button("Toggle microphone")?.dataset.state;

	local.microphone.out.source.set({});
	await wait(5000);
	expect(state()).toBe("live");

	root.set(silence);
	await wait(0);
	root.set(undefined);
	await wait(900);
	expect(state()).toBe("live");
	await wait(100);
	expect(state()).toBe("suspended");
});

test("choosing the default microphone in use turns it off instead of pinning it", async () => {
	const local = fake();
	const { device } = local.microphone;
	local.core.microphone.enabled.set(true);
	device.out.available.set(devices("built-in", "headset"));
	device.out.active.set("built-in");
	show(Microphone, local);

	const choose = async (label: string) => {
		button("Microphone settings")?.click();
		await wait(0);
		const choice = Array.from(document.querySelectorAll("button")).find((el) => el.textContent === label);
		if (!choice) throw new Error(`no such choice: ${label}`);
		choice.click();
		await wait(0);
	};

	await choose("built-in");
	expect(local.core.microphone.enabled.peek()).toBe(false);
	expect(Settings.microphone.device.peek()).toBeUndefined();

	local.core.microphone.enabled.set(true);
	await wait(0);
	await choose("headset");
	expect(local.core.microphone.enabled.peek()).toBe(true);
	expect(Settings.microphone.device.peek()).toBe("headset");
});

// The meter taps the capture's graph, which needs an analyser.
const silence = { context: {}, connect() {}, disconnect() {} } as unknown as AudioNode;
globalThis.AnalyserNode ??= class {
	frequencyBinCount = 512;
	getByteTimeDomainData(data: Uint8Array) {
		data.fill(128);
	}
} as unknown as typeof AnalyserNode;

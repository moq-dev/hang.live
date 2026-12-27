import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import type { Source } from "@moq/publish";
import { Signal } from "@moq/signals";
import { type JSX, render } from "@solidjs/web";
import { flush } from "solid-js";
import { Camera, Controls, Fullscreen, Microphone, Screen } from "./controls";
import type { Room } from "./room";
import { Canvas } from "./room/canvas";
import type { Local } from "./room/local";
import { chatFields } from "./room/metadata";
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

async function settle(millis = 0) {
	await clock.advance(Clock.Duration.millis(millis));
	flush();
}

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
			requestPermission() {},
		},
		retry() {},
	};
}

// Only what the controls read of our own capture.
function fake() {
	return {
		microphone: capture(),
		microphoneMuted: new Signal(false),
		webcam: capture(),
		cameraMuted: new Signal(false),
		screen: capture(),
		camera: { audio: { root: new Signal<AudioNode | undefined>(undefined), level: new Signal(0) } },
		core: {
			screen: { enabled: new Signal(false) },
			microphone: { enabled: new Signal(true) },
			camera: { enabled: new Signal(true) },
		},
	};
}

function show(control: (props: { local: Local }) => JSX.Element, local: ReturnType<typeof fake>) {
	const Control = control;
	dispose = render(() => <Control local={local as unknown as Local} />, document.body);
}

const text = () => document.body.textContent ?? "";
const button = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

test("settings keep keys out of chat and Escape returns focus to the trigger", async () => {
	const devices = fake();
	devices.webcam.device.out.available.set([{ deviceId: "one" }, { deviceId: "two" }] as MediaDeviceInfo[]);
	const local = {
		...devices,
		screen: capture(),
		camera: { ...devices.camera, chat: chatFields() },
		core: { ...devices.core, typing: new Signal(false) },
	} as unknown as Local;
	const room = { local } as Room;
	const canvas = new Canvas(document.createElement("canvas"));
	const unmount = render(() => <Controls name="test" local={local} room={room} canvas={canvas} />, document.body);
	dispose = () => {
		unmount();
		canvas.close();
	};
	await settle();
	const press = (key: string) =>
		document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
	for (const label of ["Microphone settings", "Camera settings", "Settings"]) {
		const trigger = button(label);
		if (!trigger) throw new Error(`Missing ${label}`);
		for (const inside of [false, true]) {
			trigger.focus();
			trigger.click();
			await settle();
			const control = document.querySelector<HTMLButtonElement>('[role="dialog"] button');
			if (!control) throw new Error(`Missing control in ${label}`);
			const target = inside ? control : trigger;
			target.focus();
			press("x");
			expect(document.activeElement).toBe(target);
			press("Escape");
			await settle();
			expect(trigger.getAttribute("aria-expanded")).toBe("false");
			expect(document.activeElement).toBe(trigger);
		}
	}
	// With the popover closed, typing still focuses chat.
	press("x");
	expect(document.activeElement?.getAttribute("aria-label")).toBe("Chat message");
});

const KINDS = [
	{ name: "microphone", Control: Microphone, source: "microphone", notice: "Mic muted by device or OS" },
	{ name: "camera", Control: Camera, source: "webcam", notice: "Camera blocked by shutter or OS" },
] as const;

for (const { name, Control, source, notice } of KINDS) {
	const setup = () => {
		const local = fake();
		show(Control, local);
		const { out, device } = local[source];
		const muted = name === "camera" ? local.cameraMuted : local.microphoneMuted;
		return { out, device, muted, enabled: local.core[name].enabled };
	};
	const toggle = () => {
		const found = button(`Toggle ${name}`);
		if (!found) throw new Error("missing toggle");
		return found;
	};

	test(`a live ${name} muted by the OS says so, and can still be turned off`, async () => {
		const { out, muted, enabled } = setup();
		out.source.set({});
		await settle();
		expect(toggle().dataset.muted).toBeUndefined();
		expect(text()).not.toContain(notice);

		muted.set(true);
		await settle();
		expect(toggle().dataset.state).toBe("live");
		expect(toggle().dataset.muted).toBe("true");
		expect(toggle().className).toContain("amber");
		expect(text()).toContain(notice);

		muted.set(false);
		await settle();
		expect(toggle().dataset.muted).toBeUndefined();
		expect(toggle().className).not.toContain("amber");
		expect(text()).not.toContain(notice);

		muted.set(true);
		await settle();
		toggle().click();
		await settle();
		expect(enabled.peek()).toBe(false);
		expect(toggle().dataset.muted).toBeUndefined();
		expect(text()).not.toContain(notice);
	});

	test(`a refused ${name} says so even when the refusal empties the device list`, async () => {
		const { out, device } = setup();
		device.out.available.set([]);
		out.state.set({ kind: "ended", reason: "dismissed" });
		await settle();
		expect(toggle().dataset.state).toBe("failed");
		expect(text()).toContain(`${Control === Camera ? "Camera" : "Microphone"} permission was refused.`);
		expect(button(`Retry ${name}`)).not.toBeNull();

		out.state.set({ kind: "ended", reason: "error", error: new DOMException("gone", "NotFoundError") });
		await settle();
		expect(toggle().dataset.state).toBe("unavailable");
		expect(text()).toContain(`No ${name} found.`);
		expect(button(`Retry ${name}`)).toBeNull();
	});
}

test("the microphone menu still offers to grant permission while its devices are unknown", async () => {
	show(Microphone, fake());
	await settle();
	button("Microphone settings")?.click();
	await settle();
	expect(text()).toContain("Grant Microphone Permission");
});

test("plugging in the first camera and unplugging the second are both announced", async () => {
	const local = fake();
	local.core.camera.enabled.set(false);
	const { available } = local.webcam.device.out;
	show(Camera, local);

	// Learning the devices, as once permission is granted, plugs nothing in.
	available.set(devices("a"));
	await settle();
	expect(text()).not.toContain("detected");

	available.set([]);
	await settle();
	expect(text()).toBe("Camera disconnected");
	available.set(devices("a"));
	await settle();
	expect(text()).toContain("New camera detected");

	// The device menu goes away with the second camera, but not the news.
	available.set(devices("a", "b"));
	await settle();
	expect(button("Camera settings")).not.toBeNull();
	available.set(devices("a"));
	await settle();
	expect(button("Camera settings")).toBeNull();
	expect(text()).toBe("Camera disconnected");
});

test("a failed microphone says why in words, and offers a retry only where one could help", async () => {
	const local = fake();
	const { state } = local.microphone.out;
	show(Microphone, local);

	state.set({ kind: "ended", reason: "dismissed" });
	await settle();
	expect(text()).toContain("Microphone permission was refused.");
	expect(button("Retry microphone")).not.toBeNull();

	state.set({ kind: "ended", reason: "error", error: new DOMException("", "NotReadableError") });
	await settle();
	expect(text()).toContain("Microphone is busy");

	local.microphone.device.out.available.set([]);
	await settle();
	expect(text()).toContain("No microphone found.");
	expect(button("Retry microphone")).toBeNull();
});

test("a share that fails says so, and one the user dismissed or stopped does not", async () => {
	const local = fake();
	const { state } = local.screen.out;
	show(Screen, local);

	for (const reason of ["dismissed", "stopped"] as const) {
		state.set({ kind: "ended", reason });
		await settle();
		expect(text()).toBe("");
	}

	state.set({ kind: "ended", reason: "error", error: new DOMException("Could not start", "NotReadableError") });
	await settle();
	expect(text()).toContain("Screen share could not start. Could not start");

	button("Retry screen share")?.click();
	expect(local.core.screen.enabled.peek()).toBe(true);
	state.set({ kind: "prompting" });
	await settle();
	expect(text()).toBe("");
});

// Whether the page was ever pressed, which browsers require before it may start audio.
function pressed(hasBeenActive: boolean) {
	Object.defineProperty(navigator, "userActivation", { configurable: true, value: { hasBeenActive } });
}

test("a microphone waiting on the page's first tap asks for it instead of reading as live", async () => {
	pressed(false);
	const local = fake();
	show(Microphone, local);
	const state = () => button("Toggle microphone")?.dataset.state;

	local.microphone.out.source.set({});
	await settle(900);
	expect(state()).toBe("live");
	const regions = Array.from(document.querySelectorAll('[role="status"]'));
	local.microphoneMuted.set(true);
	await settle(100);
	expect(state()).toBe("suspended");
	expect(text()).toContain("Mic muted by device or OS");
	const activate = Array.from(document.querySelectorAll("button")).find(
		(el) => el.textContent === "Tap to activate mic",
	);
	if (!activate) throw new Error("missing mic activation button");
	expect(regions.some((region) => region.contains(activate))).toBe(true);
	activate.click();
	expect(local.core.microphone.enabled.peek()).toBe(true);

	local.camera.audio.root.set(silence);
	await settle();
	expect(state()).toBe("live");
	expect(text()).toContain("Mic muted by device or OS");
	expect(text()).not.toContain("Tap to activate mic");
});

test("a slow start asks for no tap, but audio interrupted for good does", async () => {
	pressed(true);
	const local = fake();
	const { root } = local.camera.audio;
	show(Microphone, local);
	const state = () => button("Toggle microphone")?.dataset.state;

	local.microphone.out.source.set({});
	await settle(5000);
	expect(state()).toBe("live");

	root.set(silence);
	await settle();
	root.set(undefined);
	await settle(900);
	expect(state()).toBe("live");
	await settle(100);
	expect(state()).toBe("suspended");
});

test("choosing the default microphone in use turns it off instead of pinning it", async () => {
	const local = fake();
	const { device } = local.microphone;
	device.out.available.set(devices("built-in", "headset"));
	device.out.active.set("built-in");
	show(Microphone, local);

	const choose = async (label: string) => {
		button("Microphone settings")?.click();
		await settle();
		const choice = Array.from(document.querySelectorAll("button")).find((el) => el.textContent === label);
		if (!choice) throw new Error(`no such choice: ${label}`);
		choice.click();
		await settle();
	};

	await choose("built-in");
	expect(local.core.microphone.enabled.peek()).toBe(false);
	expect(Settings.microphone.device.peek()).toBeUndefined();

	local.core.microphone.enabled.set(true);
	await settle();
	await choose("headset");
	expect(local.core.microphone.enabled.peek()).toBe(true);
	expect(Settings.microphone.device.peek()).toBe("headset");
});

const silence = {} as AudioNode;

test("fullscreen is offered only with a usable API, and denied requests are handled", () => {
	const canvas = new Canvas(document.createElement("canvas"));
	const root = document.body.appendChild(document.createElement("div"));
	const request = mock(() => Promise.reject(new Error("denied")));
	const exit = mock(() => Promise.reject(new Error("denied")));
	const mount = () => render(() => <Fullscreen canvas={canvas} />, root);
	try {
		Object.defineProperty(document, "fullscreenEnabled", { value: true, configurable: true });
		Object.defineProperty(document.documentElement, "requestFullscreen", { value: undefined, configurable: true });
		const absent = mount();
		expect(root.querySelector("button")).toBeNull();
		canvas.toggleFullscreen();
		absent();

		Object.defineProperty(document.documentElement, "requestFullscreen", { value: request, configurable: true });
		Object.defineProperty(document, "fullscreenEnabled", { value: false, configurable: true });
		const disabled = mount();
		expect(root.querySelector("button")).toBeNull();
		disabled();

		Object.defineProperty(document, "fullscreenEnabled", { value: true, configurable: true });
		Object.defineProperty(document, "exitFullscreen", { value: exit, configurable: true });
		const enabled = mount();
		const fullscreenButton = root.querySelector("button");
		if (!fullscreenButton) throw new Error("missing fullscreen button");
		fullscreenButton.click();
		expect(request).toHaveBeenCalledTimes(1);
		Object.defineProperty(document, "fullscreenElement", { value: document.documentElement, configurable: true });
		fullscreenButton.click();
		expect(exit).toHaveBeenCalledTimes(1);
		enabled();
	} finally {
		root.remove();
		canvas.close();
		Reflect.deleteProperty(document.documentElement, "requestFullscreen");
		for (const key of ["fullscreenEnabled", "fullscreenElement", "exitFullscreen"])
			Reflect.deleteProperty(document, key);
	}
});

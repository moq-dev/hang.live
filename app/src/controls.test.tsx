import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import type { Source } from "@moq/publish";
import { Signal } from "@moq/signals";
import { type JSX, render } from "@solidjs/web";
import { flush } from "solid-js";
import { Camera, Controls, Fullscreen, Microphone } from "./controls";
import type { Room } from "./room";
import { Canvas } from "./room/canvas";
import type { Local } from "./room/local";
import { chatFields } from "./room/metadata";

let clock: Manual;
let installed: Clock.Installed;
let dispose: (() => void) | undefined;

beforeEach(() => {
	clock = new Manual();
	installed = clock.install();
});

afterEach(() => {
	dispose?.();
	dispose = undefined;
	document.body.replaceChildren();
	installed.close();
});

async function settle() {
	await clock.advance(Clock.Duration.ZERO);
	flush();
}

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
		camera: { audio: { root: new Signal<AudioNode | undefined>(undefined), level: new Signal(0) } },
		core: { microphone: { enabled: new Signal(true) }, camera: { enabled: new Signal(true) } },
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
		expect(text()).toContain("Permission was refused.");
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

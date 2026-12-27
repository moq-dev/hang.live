import { afterAll, expect, test } from "bun:test";
import { render } from "@solidjs/web";
import { createComponent } from "solid-js";
import { createSafeStorage } from "./storage";

// Stored values from an older build or a hand-edited profile, loaded before the module reads them.
localStorage.setItem("settings.microphone.gain", "NaN");
localStorage.setItem("settings.microphone.device", "mic");
localStorage.setItem("settings.microphone.enabled", "true");
localStorage.setItem("settings.camera.device", "cam");
localStorage.setItem("settings.camera.enabled", "true");
localStorage.setItem("settings.debug.tracks", "true");
localStorage.setItem("settings.oauth.token", "jwt");
localStorage.setItem("settings.oauth.verifier", "verifier");
localStorage.setItem("settings.account.guest", "a.b.c");
localStorage.setItem("settings.captions.render", "true");
localStorage.setItem("settings.captions.capture", "true");
localStorage.setItem("settings.account.name", "Alice");
localStorage.setItem("settings.account.avatar", "https://public.hang.live/avatar/uploaded.png");
const originalDpr = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3 });
localStorage.setItem("settings.render.scale", "3");
localStorage.setItem("settings.render.pixelRatio", "1.5");

const { default: Settings, Modal, defaultScale, pixelRatioOptions } = await import("./settings");

afterAll(() => {
	if (originalDpr) Object.defineProperty(window, "devicePixelRatio", originalDpr);
	else Reflect.deleteProperty(window, "devicePixelRatio");
});

test("pixel ratio choices and automatic scale stay aligned across displays", () => {
	const cases: [number, number[], number, number][] = [
		[0.75, [0.5], 0.5, 0.5],
		[1, [0.5, 1], 1, 1],
		[1.5, [0.5, 1], 1, 1],
		[2, [0.5, 1, 2], 2, 1],
		[3, [0.5, 1, 2], 2, 1],
		[4, [0.5, 1, 2, 4], 2, 1],
	];
	for (const [dpr, options, fine, coarse] of cases) {
		expect(pixelRatioOptions(dpr)).toEqual(options);
		expect(defaultScale(dpr, false)).toBe(fine);
		expect(defaultScale(dpr, true)).toBe(coarse);
	}
});

test("an unavailable ratio falls back without writing until the visitor picks a button", async () => {
	expect(localStorage.getItem("settings.render.scale")).toBeNull();
	expect(localStorage.getItem("settings.render.pixelRatio")).toBe("1.5");
	expect(Settings.render.scale.peek()).toBe(2);
	const root = document.createElement("div");
	document.body.append(root);
	const dispose = render(() => createComponent(Modal, {}), root);
	try {
		const buttons = [...root.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")];
		expect(buttons.map((button) => button.textContent)).toEqual(["0.5x", "1x", "2x"]);
		expect(buttons[2].getAttribute("aria-pressed")).toBe("true");
		buttons[2].click();
		await new Promise<void>((resolve) => setImmediate(resolve));
		expect(localStorage.getItem("settings.render.pixelRatio")).toBe("2");
		buttons[0].click();
		await new Promise<void>((resolve) => setImmediate(resolve));
		expect(localStorage.getItem("settings.render.pixelRatio")).toBe("0.5");
		expect(Settings.render.scale.peek()).toBe(0.5);
		expect(buttons[0].getAttribute("aria-pressed")).toBe("true");
	} finally {
		dispose();
		root.remove();
	}
});

test("an unparseable microphone gain loads as unity", () => {
	expect(Settings.microphone.gain.peek()).toBe(1);
});

test("credentials from builds with accounts are dropped while the profile and preferences stay", () => {
	for (const key of ["settings.oauth.token", "settings.oauth.verifier", "settings.account.guest"]) {
		expect(localStorage.getItem(key)).toBeNull();
	}
	expect(Settings.account.name.peek()).toBe("Alice");
	expect(localStorage.getItem("settings.camera.device")).toBe("cam");
	expect(localStorage.getItem("settings.debug.tracks")).toBe("true");
});

test("caption settings from an older build are dropped", () => {
	for (const key of ["settings.captions.render", "settings.captions.capture"]) {
		expect(localStorage.getItem(key)).toBeNull();
	}
});

test("capture switches start off and never persist, while device choices and gain do", async () => {
	expect(Settings.microphone.device.peek()).toBe("mic");
	expect(Settings.camera.device.peek()).toBe("cam");
	for (const kind of ["camera", "microphone"] as const) {
		const enabled = Settings[kind].enabled;
		expect(enabled.peek()).toBe(false);
		expect(localStorage.getItem(`settings.${kind}.enabled`)).toBeNull();
		enabled.set(true);
		await new Promise<void>((resolve) => setImmediate(resolve));
		expect(localStorage.getItem(`settings.${kind}.enabled`)).toBeNull();
		enabled.set(false);
	}
	expect(localStorage.getItem("settings.microphone.gain")).toBe("1");
});

test("an avatar peers would not load becomes a bundled one", () => {
	expect(Settings.account.avatar.peek()).toMatch(/^\/avatar\/(?:[1-9]|1[0-2])\.svg$/);
	expect(localStorage.getItem("settings.account.avatar")).toBe(Settings.account.avatar.peek() ?? "");
});

test("storage getter failures use an in-memory setting store", () => {
	const storage = createSafeStorage(() => {
		throw new DOMException("Storage is disabled", "SecurityError");
	});

	expect(storage.getItem("setting")).toBeNull();
	storage.setItem("setting", "value");
	expect(storage.getItem("setting")).toBe("value");
	storage.removeItem("setting");
	expect(storage.getItem("setting")).toBeNull();
});

test.each(["getItem", "setItem", "removeItem"] as const)("settings survive a failed %s", (method) => {
	const browser = {
		getItem: localStorage.getItem.bind(localStorage),
		setItem: localStorage.setItem.bind(localStorage),
		removeItem: localStorage.removeItem.bind(localStorage),
	};
	browser[method] = () => {
		throw new DOMException("Storage unavailable", method === "setItem" ? "QuotaExceededError" : "SecurityError");
	};
	const storage = createSafeStorage(() => browser);
	const key = "settings.test";
	try {
		localStorage.setItem(key, "old");
		storage.setItem(key, "new");
		expect(storage.getItem(key)).toBe("new");
		storage.removeItem(key);
		expect(storage.getItem(key)).toBeNull();
		storage.setItem(key, "updated");
		expect(storage.getItem(key)).toBe("updated");
	} finally {
		localStorage.removeItem(key);
	}
});

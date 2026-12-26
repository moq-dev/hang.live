import { expect, test } from "bun:test";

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
localStorage.setItem("settings.account.name", "Alice");
localStorage.setItem("settings.account.avatar", "https://public.hang.live/avatar/uploaded.png");

const { default: Settings } = await import("./settings");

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
	expect(Settings.account.avatar.peek()).toMatch(/^\/avatar\/\d+\.svg$/);
	expect(localStorage.getItem("settings.account.avatar")).toBe(Settings.account.avatar.peek() ?? "");
});

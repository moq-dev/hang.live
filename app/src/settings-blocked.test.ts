import { expect, test } from "bun:test";

// The settings singleton runs cleanup and loads speaker preferences during the first import.
test("settings initialize and remain editable with storage disabled", async () => {
	const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		get() {
			throw new DOMException("Storage is disabled", "SecurityError");
		},
	});
	try {
		const { default: settings } = await import("./settings");
		expect(settings.audio.volume.peek()).toBe(1);
		expect(settings.camera.enabled.peek()).toBe(false);
		settings.audio.setVolume(0.75);
		settings.camera.device.set("cam");
		settings.render.scale.set(0.5, true);
		await Promise.resolve();
		expect(settings.audio.volume.peek()).toBe(0.75);
		expect(settings.camera.device.peek()).toBe("cam");
		expect(settings.render.scale.peek()).toBe(0.5);
	} finally {
		if (original) Object.defineProperty(globalThis, "localStorage", original);
		else Reflect.deleteProperty(globalThis, "localStorage");
	}
});

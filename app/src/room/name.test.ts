import { expect, spyOn, test } from "bun:test";
import { Signal } from "@moq/signals";
import type { Broadcast } from "./broadcast";
import { fallbackName, Name } from "./name";

test("a broadcast naming no user is labelled from its path", () => {
	const identity = "external/1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
	expect(fallbackName(`${identity}/camera.hang`)).toBe("external/1b9d6bcd");
	expect(fallbackName(`${identity}/screen.hang`)).toBe("external/1b9d6bcd (screen)");
	// A path the room would not open still gets a label rather than an empty one.
	expect(fallbackName("obs")).toBe("obs");
});

test("a touch user can read a peer's name without hovering", async () => {
	const coarse = window.matchMedia("(pointer: coarse)");
	Object.defineProperty(coarse, "matches", { value: true, configurable: true });
	using media = spyOn(window, "matchMedia").mockReturnValue(coarse);
	const name = new Name({
		path: "peer/camera.hang",
		source: { role: "watch", user: { name: new Signal("Ada") } },
		overlay: () => () => {},
	} as unknown as Broadcast);
	try {
		await new Promise<void>((resolve) => queueMicrotask(resolve));
		expect(media).toHaveBeenCalledWith("(pointer: coarse)");
		const label = document.body.lastElementChild as HTMLElement;
		expect(label.textContent).toBe("Ada");
		expect(Number(label.style.opacity)).toBeGreaterThan(0);

		Object.defineProperty(coarse, "matches", { value: false });
		coarse.dispatchEvent(new Event("change"));
		expect(label.style.opacity).toBe("0");
		name.setHovering(true);
		await new Promise<void>((resolve) => queueMicrotask(resolve));
		expect(label.style.opacity).toBe("1");
	} finally {
		name.close();
	}
});

import { afterEach, expect, test } from "bun:test";
import { createRoot } from "solid-js";
import { wakes } from "./wake";

let hidden = false;
Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
afterEach(() => Reflect.deleteProperty(document, "hidden"));

test("wakes on each return of the page or the network until disposed, but not as the page hides", () => {
	createRoot((dispose) => {
		const wake = wakes();
		const send = (target: EventTarget, type: string) => {
			target.dispatchEvent(new Event(type));
			return wake.peek();
		};
		hidden = true;
		expect(send(document, "visibilitychange")).toBe(0);
		hidden = false;
		expect(send(document, "visibilitychange")).toBe(1);
		expect(send(document, "resume")).toBe(2);
		expect(send(window, "pageshow")).toBe(3);
		expect(send(window, "online")).toBe(4);

		dispose();
		expect(send(window, "online")).toBe(4);
	});
});

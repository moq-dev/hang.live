import { afterEach, expect, spyOn, test } from "bun:test";
import { yieldNow } from "@moq/clock";
import { Canvas } from "./canvas";

let canvas: Canvas | undefined;
afterEach(() => {
	canvas?.close();
	canvas = undefined;
});

// A WebGL2 context that accepts every call and draws nothing.
const gl = new Proxy({} as WebGL2RenderingContext, {
	get: (_, name) => (name === "getAttribLocation" ? () => 0 : name === "getExtension" ? () => null : () => ({})),
});

test("a lost context reports the outage until one is restored, even after a restore that failed", async () => {
	const element = document.createElement("canvas");
	let available = true;
	element.getContext = (() => (available ? gl : null)) as typeof element.getContext;
	const event = async (name: string) => {
		element.dispatchEvent(new Event(name, { cancelable: true }));
		await yieldNow();
	};

	canvas = new Canvas(element);
	expect(canvas.supported).toBe(true);
	expect(canvas.outage.peek()).toBeUndefined();

	await event("webglcontextlost");
	expect(canvas.outage.peek()).toBe("lost");
	expect(canvas.context.peek()).toBeUndefined();

	available = false;
	const logged = spyOn(console, "error").mockImplementation(() => {});
	try {
		await event("webglcontextrestored");
		expect(logged).toHaveBeenCalledTimes(1);
	} finally {
		logged.mockRestore();
	}
	expect(canvas.outage.peek()).toBe("failed");
	expect(canvas.context.peek()).toBeUndefined();

	available = true;
	await event("webglcontextrestored");
	expect(canvas.outage.peek()).toBeUndefined();
	expect(canvas.context.peek()).toBeDefined();
});

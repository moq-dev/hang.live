import { expect, mock, test } from "bun:test";
import { render } from "solid-js/web";
import { Fullscreen } from "./controls";
import { Canvas } from "./room/canvas";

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
		const button = root.querySelector("button");
		if (!button) throw new Error("missing fullscreen button");
		button.click();
		expect(request).toHaveBeenCalledTimes(1);
		Object.defineProperty(document, "fullscreenElement", { value: document.documentElement, configurable: true });
		button.click();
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

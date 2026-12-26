import { afterAll, beforeAll, expect, mock, spyOn, test } from "bun:test";
import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import * as Api from "./api";
import type { Canvas } from "./room/canvas";
import { Local } from "./room/local";
import Settings from "./settings";

// The tests have no Web Audio, and the preview never plays a sound.
const sound = await import("./room/sound");
mock.module("./room/sound", () => ({
	...sound,
	Sound: class {
		close() {}
	},
}));
const { Sup } = await import("./sup");

// The Worker never answers, so the page stays on its preview and dials nothing.
const join = spyOn(Api, "join").mockImplementation(() => new Promise(() => {}));
const root = document.createElement("div");

beforeAll(() => document.body.append(root));
afterAll(() => join.mockRestore());

const open = (room: string) =>
	render(() => createComponent(Sup, { canvas: { supported: true } as Canvas, room }), root);

test("leaving a room turns off the camera and microphone for the next one", () => {
	const leave = open("a");
	Local.join.set(true);
	Settings.camera.enabled.set(true);
	Settings.microphone.enabled.set(true);
	leave();

	const left = open("b");
	expect(join.mock.calls.map(([room]) => room)).toEqual(["a", "b"]);
	expect(Settings.camera.enabled.peek()).toBe(false);
	expect(Settings.microphone.enabled.peek()).toBe(false);
	expect(Local.join.peek()).toBe(false);
	left();
});

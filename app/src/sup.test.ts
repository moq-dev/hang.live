import { afterAll, beforeAll, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import * as Api from "./api";
import type { Canvas } from "./room/canvas";
import Settings from "./settings";

// The tests have no Web Audio, and the connecting page never plays a sound.
const sound = await import("./room/sound");
mock.module("./room/sound", () => ({
	...sound,
	Sound: class {
		close() {}
	},
}));
const { Sup } = await import("./sup");

// The Worker never answers, so the page stays connecting and dials nothing.
const join = spyOn(Api, "join").mockImplementation(() => new Promise(() => {}));
const root = document.createElement("div");

beforeAll(() => {
	location.href = "https://hang.test/@friends";
	// happy-dom has no media devices. Allow enumeration while waiting for a grant.
	Object.defineProperty(navigator, "mediaDevices", {
		value: Object.assign(new EventTarget(), { enumerateDevices: async () => [] }),
	});
	document.body.append(root);
});
afterAll(() => join.mockRestore());
beforeEach(() => join.mockClear());

const open = (room: string) =>
	render(() => createComponent(Sup, { canvas: { supported: true } as Canvas, room }), root);

test("leaving a room turns off the camera and microphone for the next one", () => {
	const leave = open("a");
	expect(Settings.camera.enabled.peek()).toBe(false);
	expect(Settings.microphone.enabled.peek()).toBe(false);
	Settings.camera.enabled.set(true);
	Settings.microphone.enabled.set(true);
	leave();

	const left = open("b");
	expect(join.mock.calls.map(([room]) => room)).toEqual(["a", "b"]);
	expect(Settings.camera.enabled.peek()).toBe(false);
	expect(Settings.microphone.enabled.peek()).toBe(false);
	left();
});

test("a failed grant offers a way home and a fresh attempt without entering the room", async () => {
	join.mockRejectedValueOnce(new Error("Offline"));
	const leave = open("friends");
	try {
		expect(root.querySelector('[role="status"]')?.textContent).toBe("Connecting…");
		await new Promise<void>((resolve) => setImmediate(resolve));
		expect(root.querySelector('[role="alert"]')?.textContent).toContain("Offline");
		expect(root.querySelector("a")?.getAttribute("href")).toBe("/");
		const retry = root.querySelector("button");
		expect(retry?.textContent).toContain("Retry");
		retry?.click();
		await new Promise<void>((resolve) => setImmediate(resolve));
		expect(root.querySelector('[role="status"]')?.textContent).toBe("Connecting…");
		expect(join.mock.calls.map(([room]) => room)).toEqual(["friends", "friends"]);
	} finally {
		leave();
	}
});

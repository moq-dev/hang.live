import { afterEach, beforeEach, expect, test } from "bun:test";
import { Effect, Signal } from "@moq/signals";
import type { Broadcast } from "./broadcast";
import { Vector } from "./geometry";
import type { GLContext } from "./gl/context";
import { Video } from "./video";

const requests: string[] = [];
const uploads: string[] = [];
const broken = new Set<string>();

// Complete even cached loads inside the src setter.
class TestImage extends EventTarget {
	width = 0;
	height = 0;
	naturalWidth = 64;
	naturalHeight = 64;
	#src = "";

	get src() {
		return this.#src;
	}

	set src(value: string) {
		this.#src = new URL(value, location.href).href;
		const path = new URL(this.#src).pathname;
		requests.push(path);
		this.dispatchEvent(new Event(broken.has(path) ? "error" : "load"));
	}
}

const real = { image: globalThis.Image, random: Math.random, getContext: HTMLCanvasElement.prototype.getContext };
const page = (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM;
const original = location.href;
let drawn: string;
const gl = {
	createTexture: () => ({}),
	deleteTexture() {},
	bindTexture() {},
	texParameteri() {},
	texImage2D(...args: unknown[]) {
		if (args.at(-1) instanceof HTMLCanvasElement) uploads.push(drawn);
	},
};

beforeEach(() => {
	requests.length = uploads.length = 0;
	broken.clear();
	page.setURL("https://hang.test/");
	globalThis.Image = TestImage as unknown as typeof Image;
	Math.random = () => 0;
	HTMLCanvasElement.prototype.getContext = (() => ({
		drawImage(image: TestImage) {
			drawn = new URL(image.src).pathname;
		},
	})) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

afterEach(() => {
	page.setURL(original);
	globalThis.Image = real.image;
	Math.random = real.random;
	HTMLCanvasElement.prototype.getContext = real.getContext;
});

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

function tile(url: string) {
	const signals = new Effect();
	const avatar = new Signal<string | undefined>(url);
	const context = new Signal<Pick<GLContext, "gl"> | undefined>({ gl: gl as unknown as WebGL2RenderingContext });
	const broadcast = {
		signals,
		canvas: { context },
		bounds: new Signal({ size: Vector.create(128, 128) }),
		source: {
			role: "watch",
			user: { avatar },
			video: { frame: new Signal(undefined), display: new Signal(undefined) },
		},
	};
	const video = new Video(broadcast as unknown as Broadcast);
	return { video, avatar, context, [Symbol.dispose]: () => signals.close() };
}

test("cached avatars upload immediately and a bad replacement keeps the last good avatar", async () => {
	using room = tile("/avatar/1.svg");
	await settle();
	expect(room.video.avatarSize.peek()?.x).toBe(64);
	expect(uploads).toEqual(["/avatar/1.svg"]);
	broken.add("/avatar/2.svg");
	room.avatar.set("/avatar/2.svg");
	await settle();
	expect(requests).toEqual(["/avatar/1.svg", "/avatar/2.svg", "/avatar/1.svg"]);
	expect(uploads.at(-1)).toBe("/avatar/1.svg");
});

test("when both URLs fail while WebGL is lost, a distinct bundled image reaches the restored texture", async () => {
	using room = tile("/avatar/1.svg");
	await settle();
	const context = room.context.peek();
	room.context.set(undefined);
	await settle();
	broken.add("/avatar/1.svg");
	broken.add("/avatar/2.svg");
	room.avatar.set("/avatar/2.svg");
	await settle();
	expect(requests).toEqual(["/avatar/1.svg", "/avatar/2.svg", "/avatar/1.svg", "/avatar/3.svg"]);
	expect(uploads).toEqual(["/avatar/1.svg"]);
	room.context.set(context);
	await settle();
	expect(uploads).toEqual(["/avatar/1.svg", "/avatar/3.svg"]);
});

test("failure of the bundled fallback ends the load attempts", async () => {
	broken.add("/avatar/1.svg");
	broken.add("/avatar/2.svg");
	using room = tile("/avatar/1.svg");
	await settle();
	expect(requests).toEqual(["/avatar/1.svg", "/avatar/2.svg"]);
	expect(room.video.avatarSize.peek()).toBeUndefined();
});

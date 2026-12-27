import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import type * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import * as Catalog from "@moq/hang/catalog";
import * as Json from "@moq/json";
import * as Moq from "@moq/net";
import { Member } from "@moq/room";
import { Signal } from "@moq/signals";
import { WatchBroadcast } from "./watch";

// Announcements, catalogs, and codec probes settle on microtasks, all of which run before the next task.
const settle = async () => {
	for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setImmediate(resolve));
};

const name = Moq.Path.from("alice/camera.hang");
const native = Object.getOwnPropertyDescriptor(globalThis, "VideoDecoder");

let installed: Clock.Installed;
let origin: Moq.Origin.Producer;
let published: Moq.Broadcast.Producer;
let watch: WatchBroadcast;
let supported: boolean;
let broken: boolean;
let quiet: { mockRestore(): void }[];

beforeEach(async () => {
	installed = new Manual().install();
	quiet = [spyOn(console, "error").mockImplementation(() => {}), spyOn(console, "warn").mockImplementation(() => {})];
	supported = true;
	broken = false;
	// Bun has no WebCodecs, so answer the support probe and accept whatever is decoded.
	Object.defineProperty(globalThis, "VideoDecoder", {
		configurable: true,
		value: class {
			static isConfigSupported = async () => ({ supported });
			configure() {
				if (broken) throw new DOMException("no decoder left", "OperationError");
			}
			decode() {}
			reset() {}
			close() {}
		},
	});

	origin = new Moq.Origin.Producer();
	published = origin.route(name).broadcast;
	const track = published.createTrack(Catalog.TRACK);
	if (!track) throw new Error("the catalog track was refused");
	new Json.Snapshot.Producer<Catalog.Root>({ track, deltas: false }).update(
		{
			video: {
				renditions: { video: Catalog.VideoConfigSchema.parse({ codec: "vp8", container: { kind: "legacy" } }) },
			},
		},
		Moq.Time.Timestamp.unscaled(0n),
	);
});
afterEach(() => {
	watch.close();
	origin.close();
	installed.close();
	if (native) Object.defineProperty(globalThis, "VideoDecoder", native);
	else Reflect.deleteProperty(globalThis, "VideoDecoder");
	for (const spy of quiet) spy.mockRestore();
});

async function start() {
	const connection = {
		origin: new Signal<Moq.Origin.Reader | undefined>(origin.consume()),
		transport: new Signal(undefined),
		viewers: undefined,
	} as unknown as Moq.Connection;
	watch = new WatchBroadcast({
		member: new Member({ kind: "camera", path: name, origin: connection.origin }),
		connection,
		visible: new Signal(true),
		muted: new Signal(true),
		volume: new Signal(1),
	});
	await settle();
}

test("a codec this browser lacks is told apart from a failure to decode", async () => {
	supported = false;
	await start();
	expect(watch.status.peek()).toBe("live");
	expect(watch.video.unsupported.peek()?.name).toBe("NotSupportedError");
	expect(watch.video.error.peek()).toBeUndefined();
	expect(watch.video.active.peek()).toBeUndefined();
});

test("a retry recovers from an error that would otherwise stay", async () => {
	const track = published.createTrack("video");
	broken = true;
	await start();
	const { error, active } = watch.video;
	expect(error.peek()?.message).toBe("no decoder left");

	// A decoder that would work by now changes nothing by itself.
	broken = false;
	await settle();
	expect(error.peek()?.message).toBe("no decoder left");
	expect(track?.demand().wanted.peek()).toBe(false);

	// The same readables follow the new player, since tiles hold on to them.
	watch.retry();
	await settle();
	expect(error.peek()).toBeUndefined();
	expect(active.peek()).toBe("video");
	expect(watch.status.peek()).toBe("live");
	expect(track?.demand().wanted.peek()).toBe(true);
});

test("closing releases the player a retry made, and a later retry starts none", async () => {
	const track = published.createTrack("video");
	await start();
	watch.retry();
	await settle();
	expect(track?.demand().wanted.peek()).toBe(true);

	watch.close();
	watch.retry();
	await settle();
	expect(track?.demand().wanted.peek()).toBe(false);
	expect(watch.feedback()).toEqual({});
});

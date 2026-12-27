import { afterEach, beforeEach, expect, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import { Effect, type Getter, Signal } from "@moq/signals";
import type * as Watch from "@moq/watch";
import { type Trouble, trouble } from "./status";

let clock: Manual;
let installed: Clock.Installed;
let effect: Effect;
let source: ReturnType<typeof live>;
let current: Getter<Trouble | undefined>;

// A live broadcast with a camera and a microphone, whose first picture hasn't arrived.
function live() {
	const media = () => ({
		active: new Signal<string | undefined>("hd"),
		error: new Signal<Error | undefined>(undefined),
		unsupported: new Signal<Error | undefined>(undefined),
		available: new Signal<Record<string, { enabled?: boolean }>>({}),
		catalog: new Signal<{ renditions: Record<string, { enabled?: boolean }> } | undefined>({
			renditions: { hd: {} },
		}),
	});
	return {
		status: new Signal<Watch.Status | undefined>("live"),
		video: {
			...media(),
			frame: new Signal<VideoFrame | undefined>(undefined),
			stalled: new Signal<boolean | undefined>(true),
		},
		audio: media(),
	};
}

beforeEach(() => {
	clock = new Manual();
	installed = clock.install();
	effect = new Effect();
	source = live();
	current = trouble(effect, source);
});
afterEach(() => {
	effect.close();
	installed.close();
});

const after = async (millis: number) => {
	await clock.advance(Clock.Duration.millis(millis));
	return current.peek();
};
const picture = (timestamp: number) => ({ timestamp }) as VideoFrame;

test("a prompt first picture never shows as buffering, and a late one does", async () => {
	expect(await after(400)).toBeUndefined();
	source.video.frame.set(picture(1));
	source.video.stalled.set(false);
	expect(await after(1000)).toBeUndefined();

	source.video.frame.set(undefined);
	source.video.stalled.set(true);
	expect(await after(499)).toBeUndefined();
	expect(await after(1)).toEqual({ kind: "buffering" });
});

test("a frozen picture shows at once, until the next one or the camera turns off", async () => {
	source.video.frame.set(picture(1));
	source.video.stalled.set(false);
	expect(await after(0)).toBeUndefined();

	source.video.stalled.set(true);
	expect(await after(0)).toEqual({ kind: "buffering" });
	source.video.frame.set(picture(2));
	source.video.stalled.set(false);
	expect(await after(0)).toBeUndefined();

	source.video.stalled.set(true);
	source.video.active.set(undefined);
	expect(await after(1000)).toBeUndefined();
});

test("an error hides the buffering it causes, and only a failure offers a retry", async () => {
	source.video.unsupported.set(new Error("no codec"));
	expect(await after(1000)).toEqual({ kind: "stopped", text: "Unsupported video codec", retry: false });

	source.audio.error.set(new Error("decode"));
	expect(await after(0)).toEqual({ kind: "stopped", text: "Unsupported video codec, Audio failed", retry: true });

	source.video.unsupported.set(undefined);
	source.audio.error.set(undefined);
	source.video.error.set(new Error("decode"));
	expect(await after(0)).toEqual({ kind: "stopped", text: "Video failed", retry: true });

	source.video.error.set(undefined);
	source.video.stalled.set(false);
	expect(await after(0)).toBeUndefined();
});

for (const kind of ["video", "audio"] as const) {
	test(`an unsupported ${kind} codec matters only while a rendition is enabled`, async () => {
		const media = source[kind];
		media.active.set(undefined);
		media.unsupported.set(new Error("no codec"));
		const stopped = { kind: "stopped" as const, text: `Unsupported ${kind} codec`, retry: false };
		expect(await after(0)).toEqual(stopped);
		media.catalog.set({ renditions: { hd: { enabled: false } } });
		expect(await after(0)).toBeUndefined();
		media.catalog.set({ renditions: { hd: { enabled: false }, sd: { enabled: true } } });
		expect(await after(0)).toEqual(stopped);
	});

	test(`only disabled ${kind} renditions are playable`, async () => {
		const media = source[kind];
		media.active.set(undefined);
		media.catalog.set({ renditions: { hd: {}, sd: { enabled: false } } });
		expect(await after(0)).toBeUndefined();
		media.available.set({ sd: { enabled: false } });
		expect(await after(0)).toEqual({ kind: "stopped", text: `Unsupported ${kind} codec`, retry: false });
		media.catalog.set({ renditions: { hd: {}, sd: {} } });
		expect(await after(0)).toBeUndefined();
	});
}

test("a failure goes away with the media that failed, and returns with it", async () => {
	source.video.frame.set(picture(1));
	source.video.stalled.set(false);
	for (const [media, text] of [
		[source.video, "Video failed"],
		[source.audio, "Audio failed"],
	] as const) {
		media.error.set(new Error("decode"));
		expect(await after(0)).toEqual({ kind: "stopped", text, retry: true });
		media.active.set(undefined);
		expect(await after(1000)).toBeUndefined();
		media.active.set("hd");
		expect(await after(0)).toEqual({ kind: "stopped", text, retry: true });
		media.error.set(undefined);
	}
});

test("a refused broadcast can be retried, and one that is offline is no trouble", async () => {
	source.status.set("error");
	expect(await after(0)).toEqual({ kind: "stopped", text: "Broadcast failed", retry: true });
	source.status.set("unsupported");
	expect(await after(0)).toEqual({ kind: "stopped", text: "Unsupported broadcast", retry: false });

	source.video.error.set(new Error("decode"));
	source.status.set("offline");
	expect(await after(1000)).toBeUndefined();
});

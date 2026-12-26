import { afterEach, beforeEach, expect, test } from "bun:test";
import { Effect, Signal } from "@moq/signals";

// Web Audio stand-ins: decoding yields a marker buffer and starting a source records it.
const started: unknown[] = [];

class FakeNode {
	connect() {}
	disconnect() {}
}

class FakeContext {
	state = "running";
	currentTime = 0;
	destination = new FakeNode();
	decodeAudioData(data: ArrayBuffer) {
		return Promise.resolve({ bytes: data.byteLength });
	}
	close() {
		return Promise.resolve();
	}
}

class FakeGain extends FakeNode {
	gain = {
		value: 1,
		cancelScheduledValues() {},
		setValueAtTime() {},
		linearRampToValueAtTime() {},
	};
}

class FakeSource extends FakeNode {
	buffer: unknown;
	constructor(_context: unknown, options: { buffer: unknown }) {
		super();
		this.buffer = options.buffer;
	}
	start() {
		started.push(this.buffer);
	}
}

const real = { fetch: globalThis.fetch };
let requests: string[] = [];
let respond: (url: string) => Response = () => new Response(new Uint8Array(8));

beforeEach(() => {
	started.length = 0;
	requests = [];
	respond = () => new Response(new Uint8Array(8));
	Object.assign(globalThis, {
		AudioContext: FakeContext,
		GainNode: FakeGain,
		AudioBufferSourceNode: FakeSource,
		fetch: (url: string) => {
			requests.push(url);
			return Promise.resolve(respond(url));
		},
	});
});

afterEach(() => {
	globalThis.fetch = real.fetch;
});

const { Sound, steer } = await import("./sound");

test("a chime whose first load failed plays once the network recovers", async () => {
	const sound = new Sound({ enabled: true });

	respond = () => new Response("down", { status: 503 });
	await expect(sound.notification("select")).rejects.toThrow("503");
	expect(started).toHaveLength(0);

	respond = () => new Response(new Uint8Array(8));
	await sound.notification("select");
	expect(started).toHaveLength(1);
	sound.close();
});

test("a loaded chime is fetched once and reused", async () => {
	const sound = new Sound({ enabled: true });

	await sound.notification("select");
	await sound.notification("select");

	expect(requests).toEqual(["/notification/select.opus"]);
	expect(started).toHaveLength(2);
	sound.close();
});

test("steer anchors every frame's ramp and holds the current pan on disposal", async () => {
	const calls: [string, ...number[]][] = [];
	const context = { currentTime: 1 };
	const pan = {
		value: 0.25,
		cancelScheduledValues(time: number) {
			calls.push(["cancel", time]);
		},
		setValueAtTime(value: number, time: number) {
			calls.push(["set", value, time]);
		},
		linearRampToValueAtTime(value: number, time: number) {
			calls.push(["ramp", value, time]);
		},
	};
	const panner = { context, pan } as unknown as StereoPannerNode;
	const target = new Signal(2);
	const effect = new Effect((run) => steer(run, panner, run.get(target)));
	await Promise.resolve();
	expect(calls.splice(0)).toEqual([
		["cancel", 1],
		["set", 0.25, 1],
		["ramp", 1, 1.2],
	]);

	for (const [current, next, clamped] of [
		[0.31, -2, -1],
		[0.2, 0.75, 0.75],
	]) {
		context.currentTime += 1 / 60;
		const now = context.currentTime;
		pan.value = current;
		target.set(next);
		// Let the signal notify its subscribers and the effect rerun.
		await new Promise<void>((resolve) => queueMicrotask(resolve));
		expect(calls.splice(0)).toEqual([
			["cancel", now],
			["set", current, now],
			["cancel", now],
			["set", current, now],
			["ramp", clamped, now + 0.2],
		]);
	}

	context.currentTime += 1 / 60;
	pan.value = 0.24;
	effect.close();
	expect(calls).toEqual([
		["cancel", context.currentTime],
		["set", 0.24, context.currentTime],
	]);
});

import { expect, test } from "bun:test";
import { Effect, Signal } from "@moq/signals";
import { Audio, detach, effectiveGain, steer } from "./audio";
import type { Broadcast } from "./broadcast";

// A source node whose `disconnect` records the target and optionally throws.
function source(error?: unknown) {
	const calls: AudioNode[] = [];
	const node = {
		disconnect(target: AudioNode) {
			calls.push(target);
			if (error) throw error;
		},
	} as unknown as AudioNode;
	return { node, calls };
}

const analyser = {} as AudioNode;

test("detach disconnects only the analyser's edge", () => {
	const { node, calls } = source();
	detach(node, analyser);
	expect(calls).toEqual([analyser]);
});

test("detach treats an already-removed edge as detached", () => {
	const { node } = source(new DOMException("not connected", "InvalidAccessError"));
	expect(() => detach(node, analyser)).not.toThrow();
});

test("detach rethrows other failures", () => {
	const failure = new DOMException("closed", "InvalidStateError");
	expect(() => detach(source(failure).node, analyser)).toThrow(failure);
	const other = new Error("boom");
	expect(() => detach(source(other).node, analyser)).toThrow(other);
});

test("a tile plays at the room's volume scaled by the peer's", () => {
	expect(effectiveGain(true, 1, false, 1)).toBe(1);
	expect(effectiveGain(true, 0.5, false, 0.5)).toBe(0.25);
	// A boosted room is attenuated from its boost, with no dead zone at the top of the slider.
	expect(effectiveGain(true, 2, false, 1)).toBe(2);
	expect(effectiveGain(true, 2, false, 0.75)).toBe(1.5);
});

test("muting either the room or the peer silences a tile", () => {
	expect(effectiveGain(false, 2, false, 1)).toBe(0);
	expect(effectiveGain(true, 2, true, 1)).toBe(0);
	expect(effectiveGain(false, 2, true, 1)).toBe(0);
});

// Signals settle on microtasks, all of which run before the next task.
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

// A context whose analysers all read `sample`, a byte where 128 is silence.
class FakeContext {
	sample = 128;
	currentTime = 0;
}

class FakeNode {
	readonly context: FakeContext;
	constructor(context: FakeContext) {
		this.context = context;
	}
	pan = { value: 0, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} };
	connect() {}
	disconnect() {}
	getByteTimeDomainData(data: Uint8Array) {
		data.fill(this.context.sample);
	}
}

test("our level and ring follow the microphone, and fall silent with it", async () => {
	Object.assign(globalThis, { AnalyserNode: FakeNode, StereoPannerNode: FakeNode });
	const microphone = new FakeContext();
	const root = new Signal<AudioNode | undefined>(new FakeNode(microphone) as unknown as AudioNode);
	const level = new Signal(0);
	const audio = new Audio({ source: { role: "publish", audio: { root, level } } } as unknown as Broadcast);
	await settle();

	audio.tick();
	expect(audio.volume).toBe(0);
	expect(level.peek()).toBe(0);

	microphone.sample = 255;
	audio.tick();
	const spoken = audio.volume;
	expect(spoken).toBeGreaterThan(0);
	expect(level.peek()).toBe(spoken);

	root.set(undefined);
	await settle();
	expect(level.peek()).toBe(0);
	audio.tick();
	expect(level.peek()).toBe(0);
	expect(audio.volume).toBeLessThan(spoken);
	audio.close();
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

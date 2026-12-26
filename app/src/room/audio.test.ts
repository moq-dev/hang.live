import { expect, test } from "bun:test";
import { Signal } from "@moq/signals";
import { Audio, detach } from "./audio";
import type { Broadcast } from "./broadcast";
import type { Sound } from "./sound";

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
	pan = { cancelScheduledValues() {}, linearRampToValueAtTime() {} };
	connect() {}
	disconnect() {}
	getByteTimeDomainData(data: Uint8Array) {
		data.fill(this.context.sample);
	}
}

test("our level follows the microphone but not notifications, and falls silent with it", async () => {
	Object.assign(globalThis, { AnalyserNode: FakeNode, StereoPannerNode: FakeNode });
	const microphone = new FakeContext();
	const speaker = new FakeContext();
	const root = new Signal<AudioNode | undefined>(new FakeNode(microphone) as unknown as AudioNode);
	const level = new Signal(0);
	const audio = new Audio(
		{ source: { role: "publish", audio: { root, level } } } as unknown as Broadcast,
		{ context: speaker, gain: new FakeNode(speaker) } as unknown as Sound,
	);
	await settle();

	speaker.sample = 255;
	audio.tick();
	expect(audio.volume).toBeGreaterThan(0);
	expect(level.peek()).toBe(0);

	microphone.sample = 255;
	audio.tick();
	expect(level.peek()).toBeGreaterThan(0);

	root.set(undefined);
	await settle();
	expect(level.peek()).toBe(0);
	audio.tick();
	expect(level.peek()).toBe(0);
	audio.close();
});

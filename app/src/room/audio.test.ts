import { expect, test } from "bun:test";
import { Signal } from "@moq/signals";
import { Audio, detach } from "./audio";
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

// Signals settle on microtasks, all of which run before the next task.
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

// A context whose analysers all read `sample`, a byte where 128 is silence.
class FakeContext {
	sample = 128;
}

class FakeNode {
	readonly context: FakeContext;
	constructor(context: FakeContext) {
		this.context = context;
	}
	connect() {}
	disconnect() {}
	getByteTimeDomainData(data: Uint8Array) {
		data.fill(this.context.sample);
	}
}

test("our level and ring follow the microphone, and fall silent with it", async () => {
	Object.assign(globalThis, { AnalyserNode: FakeNode });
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

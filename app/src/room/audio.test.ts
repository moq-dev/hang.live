import { expect, test } from "bun:test";
import { detach } from "./audio";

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

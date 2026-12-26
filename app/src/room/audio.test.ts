import { expect, test } from "bun:test";
import { detach, effectiveGain } from "./audio";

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

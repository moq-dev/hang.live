import { expect, test } from "bun:test";
import { Signal } from "@moq/signals";
import { createEffect, createRoot, flush } from "solid-js";
import { solid } from "./solid";

// Lets the signal deliver its change on a microtask, then applies what that queued in Solid.
async function settle() {
	await Promise.resolve();
	flush();
}

test("a function value is stored, never run", async () => {
	const fail = () => {
		throw new Error("ran the value");
	};
	const signal = new Signal<() => void>(fail);
	const { read, dispose } = createRoot((dispose) => ({ read: solid(signal), dispose }));
	expect(read()).toBe(fail);

	const next = () => fail();
	signal.set(next);
	await settle();
	expect(read()).toBe(next);
	dispose();
});

test("an in-place change reaches effects until the owner is disposed", async () => {
	const signal = new Signal(new Set<string>());
	const seen: string[][] = [];
	const dispose = createRoot((dispose) => {
		createEffect(solid(signal), (names) => {
			seen.push([...names]);
		});
		return dispose;
	});
	await settle();
	signal.mutate((names) => names.add("a"));
	await settle();
	expect(seen).toEqual([[], ["a"]]);

	dispose();
	signal.mutate((names) => names.add("b"));
	await settle();
	expect(seen).toEqual([[], ["a"]]);
});

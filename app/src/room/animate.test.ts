import { afterEach, beforeEach, expect, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import { Effect } from "@moq/signals";
import { animate } from "./animate";

let clock: Manual;
let installed: Clock.Installed;
let effect: Effect;
// The repaint the page asked for, which a browser runs as soon as it can.
let due: FrameRequestCallback | undefined;
const real = { request: globalThis.requestAnimationFrame, cancel: globalThis.cancelAnimationFrame };

beforeEach(() => {
	clock = new Manual();
	installed = clock.install();
	effect = new Effect();
	due = undefined;
	globalThis.requestAnimationFrame = (callback) => {
		due = callback;
		return 1;
	};
	globalThis.cancelAnimationFrame = () => {
		due = undefined;
	};
});

afterEach(() => {
	effect.close();
	installed.close();
	globalThis.requestAnimationFrame = real.request;
	globalThis.cancelAnimationFrame = real.cancel;
});

// Repaint, holding the page for `paint` after the callback, then return how long the page is free before the next.
async function repaint(paint: Clock.Duration): Promise<number> {
	const callback = due;
	if (!callback) throw new Error("no repaint was asked for");
	due = undefined;
	callback(Clock.now().since(Clock.Instant.ZERO).asMillis());
	clock.jump(paint);
	const free = Clock.now();
	// Read afresh, since the timers fired above may have asked for one.
	const waiting = () => due === undefined;
	while (waiting()) await clock.fire();
	return Clock.now().since(free).asMillis();
}

test("a repaint slower than the display leaves the page as long to do everything else", async () => {
	animate(effect, () => {});
	const paint = Clock.Duration.millis(55);
	// The second repaint was already asked for when the first turned out slow.
	await repaint(paint);
	for (let i = 0; i < 5; i++) expect(await repaint(paint)).toBeGreaterThanOrEqual(paint.asMillis());
});

test("a quick repaint asks for the next one at once, even after a slow one", async () => {
	let draws = 0;
	animate(effect, () => {
		draws++;
	});
	const quick = Clock.Duration.millis(2);
	for (let i = 0; i < 3; i++) expect(await repaint(quick)).toBe(0);
	await repaint(Clock.Duration.millis(55));
	for (let i = 0; i < 3; i++) expect(await repaint(quick)).toBe(0);
	expect(draws).toBe(7);
});

test("closing stops repaints, even during a rest", async () => {
	animate(effect, () => {});
	await repaint(Clock.Duration.millis(55));
	const callback = due;
	due = undefined;
	callback?.(0);
	clock.jump(Clock.Duration.millis(55));
	effect.close();
	await clock.advance(Clock.Duration.secs(1));
	expect(due).toBeUndefined();
});

test("a long pause caps the rest before rendering resumes", async () => {
	animate(effect, () => {});
	await repaint(Clock.Duration.millis(55));
	// The slow repaint's rest is measured after a suspended event loop wakes up.
	expect(await repaint(Clock.Duration.secs(60))).toBe(1000);
});

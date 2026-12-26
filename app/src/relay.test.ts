import { afterEach, beforeEach, expect, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import { Signal } from "@moq/signals";
import { renew } from "./relay";

let clock: Manual;
let installed: Clock.Installed;

beforeEach(() => {
	clock = new Manual();
	installed = clock.install();
});

afterEach(() => installed.close());

type Grant = { token: string; lifetime?: number };

// A signer answering from `script` in order, recording the second each call came at.
function signer(script: (Grant | Error)[]) {
	const calls: number[] = [];
	const sign = async () => {
		calls.push(Clock.now().since(Clock.Instant.ZERO).asSecs());
		const next = script.shift();
		if (!next) throw new Error("unscripted sign");
		if (next instanceof Error) throw next;
		return next;
	};
	return { calls, sign };
}

test("renews once half of each token's lifetime passed", async () => {
	const { calls, sign } = signer([
		{ token: "a", lifetime: 600 },
		{ token: "b", lifetime: 600 },
		{ token: "c", lifetime: 100 },
		{ token: "d", lifetime: 100 },
	]);
	const grants = renew(sign, new AbortController().signal);
	const tokens = [];
	for (let i = 0; i < 4; i++) tokens.push((await clock.drive(grants.next())).value?.token);
	expect(tokens).toEqual(["a", "b", "c", "d"]);
	expect(calls).toEqual([0, 300, 600, 650]);
});

test("a failed renewal retries while the token still works", async () => {
	const { calls, sign } = signer([
		{ token: "a", lifetime: 600 },
		new Error("offline"),
		{ token: "b", lifetime: 600 },
	]);
	const grants = renew(sign, new AbortController().signal);
	await grants.next();
	expect((await clock.drive(grants.next())).value?.token).toBe("b");
	expect(calls).toEqual([0, 300, 301]);
});

test("renewals outlasting the token back off until the API answers again", async () => {
	const { calls, sign } = signer([
		{ token: "a", lifetime: 600 },
		...Array.from({ length: 40 }, () => new Error("offline")),
		{ token: "b", lifetime: 600 },
		new Error("offline"),
		{ token: "c", lifetime: 600 },
	]);
	const grants = renew(sign, new AbortController().signal);
	await grants.next();
	expect((await clock.drive(grants.next())).value?.token).toBe("b");
	expect(calls.at(-1)).toBeGreaterThan(600);
	const gaps = calls.slice(1).map((at, i) => at - (calls[i] ?? 0));
	expect(gaps).toEqual([300, 1, 2, 4, 8, ...Array.from({ length: 36 }, () => 10)]);

	// A renewal that worked starts the next outage's backoff over.
	expect((await clock.drive(grants.next())).value?.token).toBe("c");
	expect(calls.slice(-2).map((at) => at - (calls.at(-3) ?? 0))).toEqual([300, 301]);
});

test("waking from a sleep past the renewal renews within seconds, retrying soon while the network returns", async () => {
	const { calls, sign } = signer([
		{ token: "a", lifetime: 600 },
		new Error("offline"),
		{ token: "b", lifetime: 600 },
	]);
	const grants = renew(sign, new AbortController().signal);
	await grants.next();
	const next = grants.next();
	await clock.advance(Clock.Duration.secs(60));
	clock.suspend(Clock.Duration.secs(8 * 60 * 60));
	expect((await clock.drive(next)).value?.token).toBe("b");
	expect(calls).toEqual([0, 70, 71]);
});

test("a wake after a sleep past the renewal renews at once, and one before it is due renews nothing", async () => {
	const { calls, sign } = signer([
		{ token: "a", lifetime: 600 },
		{ token: "b", lifetime: 600 },
	]);
	const wake = new Signal(0);
	const grants = renew(sign, new AbortController().signal, wake);
	await grants.next();
	const next = grants.next();
	await clock.advance(Clock.Duration.secs(63));
	wake.set(1);
	await clock.advance(Clock.Duration.secs(1));
	expect(calls).toEqual([0]);

	clock.suspend(Clock.Duration.secs(8 * 60 * 60));
	wake.set(2);
	await clock.advance(Clock.Duration.ZERO);
	expect(calls).toEqual([0, 64]);
	expect((await next).value?.token).toBe("b");
});

test("a wake ends the wait after a failed renewal and starts the backoff over", async () => {
	const { calls, sign } = signer([
		{ token: "a", lifetime: 600 },
		...Array.from({ length: 6 }, () => new Error("offline")),
		{ token: "b", lifetime: 600 },
	]);
	const wake = new Signal(0);
	const grants = renew(sign, new AbortController().signal, wake);
	await grants.next();
	const next = grants.next();
	// Failed at 300, 301, 303, 307, and 315, so the next retry is due at 325.
	await clock.advance(Clock.Duration.secs(317));
	expect(calls).toEqual([0, 300, 301, 303, 307, 315]);
	wake.set(1);
	await clock.advance(Clock.Duration.ZERO);
	expect(calls.at(-1)).toBe(317);
	expect((await clock.drive(next)).value?.token).toBe("b");
	expect(calls.at(-1)).toBe(318);
});

test("a wake while a renewal is failing retries it once at once", async () => {
	const { calls, sign } = signer([
		{ token: "a", lifetime: 600 },
		new Error("offline"),
		new Error("still offline"),
		{ token: "b", lifetime: 600 },
	]);
	const wake = new Signal(0);
	const grants = renew(
		() => {
			// The network returns with the first renewal already in flight.
			if (calls.length === 1) wake.set(1);
			return sign();
		},
		new AbortController().signal,
		wake,
	);
	await grants.next();
	expect((await clock.drive(grants.next())).value?.token).toBe("b");
	expect(calls).toEqual([0, 300, 300, 301]);
});

test("setting the wall clock back delays no renewal", async () => {
	const { calls, sign } = signer([
		{ token: "a", lifetime: 600 },
		{ token: "b", lifetime: 600 },
	]);
	const grants = renew(sign, new AbortController().signal);
	await grants.next();
	const next = grants.next();
	await clock.advance(Clock.Duration.secs(60));
	clock.stepWall(Clock.Wall.unixMillis(0));
	expect((await clock.drive(next)).value?.token).toBe("b");
	expect(calls).toEqual([0, 300]);
});

test("the first sign failing throws at once", async () => {
	const { sign } = signer([new Error("forbidden")]);
	await expect(renew(sign, new AbortController().signal).next()).rejects.toThrow("forbidden");
});

test("a grant without a lifetime needs no renewal", async () => {
	const { calls, sign } = signer([{ token: "a" }]);
	const grants = renew(sign, new AbortController().signal);
	expect((await grants.next()).value?.token).toBe("a");
	expect((await grants.next()).done).toBe(true);
	expect(calls).toEqual([0]);
});

test("aborting stops the renewals", async () => {
	const { calls, sign } = signer([{ token: "a", lifetime: 600 }]);
	const abort = new AbortController();
	const grants = renew(sign, abort.signal);
	await grants.next();
	const next = grants.next();
	await clock.advance(Clock.Duration.secs(100));
	abort.abort();
	expect((await next).done).toBe(true);
	expect(calls).toEqual([0]);
});

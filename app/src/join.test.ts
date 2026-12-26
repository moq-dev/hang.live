import { afterEach, expect, test } from "bun:test";
import { Duration, yieldNow } from "@moq/clock";
import { Manual } from "@moq/clock/test";
import * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import { type Grant, Join } from "./join";

const opened: Join[] = [];
afterEach(() => {
	for (const join of opened.splice(0)) join.close();
});

// A join over a stand-in connection whose dial failure the test sets, recording every URL it is pointed at.
function harness() {
	const connection = { url: new Signal<URL | undefined>(undefined), error: new Signal<Error | undefined>(undefined) };
	// As MoQ does, clearing the URL clears the error it left.
	connection.url.subscribe((url) => {
		if (!url) connection.error.set(undefined);
	});
	const tokens = new Signal<readonly string[]>([]);
	const identity = new Signal(Moq.Path.from("pending"));
	const wake = new Signal(0);
	const join = new Join({ connection, tokens, identity, wake });
	opened.push(join);
	const urls: (string | undefined)[] = [];
	connection.url.subscribe((url) => urls.push(url?.href));
	return { connection, tokens, identity, wake, join, urls };
}

// A single grant (no `lifetime`, so no renewals) for `room`, as the given identity.
const grant = (room: string, path = "alice"): Grant => ({
	path,
	relay: `https://relay.test/${room}`,
	token: `${room}-token`,
});

// A sign the test settles, standing in for `/room/:room/join`.
function pending() {
	const { promise, resolve, reject } = Promise.withResolvers<Grant>();
	return { sign: () => promise, resolve, reject };
}

// Let the join loop take what the settled sign returned, and the state recompute.
const settle = yieldNow;

test("a failed join reports its error and never points the connection anywhere", async () => {
	const { connection, join } = harness();
	const room = pending();
	join.start(room.sign, new AbortController().signal);
	await settle();
	expect(join.state.peek()).toEqual({ kind: "pending" });

	room.reject(new Error("Not Found"));
	await settle();
	expect(join.state.peek()).toEqual({ kind: "failed", error: new Error("Not Found") });
	expect(connection.url.peek()).toBeUndefined();
});

test("switching rooms leaves the previous one before the new grant arrives, even if it never does", async () => {
	const { connection, tokens, identity, join } = harness();
	const first = new AbortController();
	join.start(async () => grant("a"), first.signal);
	await settle();
	expect(join.state.peek()).toEqual({ kind: "granted" });
	expect(connection.url.peek()?.href).toBe("https://relay.test/a");
	expect(tokens.peek()).toEqual(["a-token"]);
	expect(identity.peek()).toBe(Moq.Path.from("alice"));

	first.abort();
	const next = pending();
	join.start(next.sign, new AbortController().signal);
	// Synchronously, so nothing more is published to the old room as us.
	expect(connection.url.peek()).toBeUndefined();
	expect(tokens.peek()).toEqual([]);
	expect(identity.peek()).toBe(Moq.Path.from("pending"));
	await settle();
	expect(join.state.peek()).toEqual({ kind: "pending" });

	next.reject(new Error("Forbidden"));
	await settle();
	expect(join.state.peek()).toEqual({ kind: "failed", error: new Error("Forbidden") });
	expect(connection.url.peek()).toBeUndefined();
});

test("an abandoned attempt's late answer changes nothing", async () => {
	const { connection, join } = harness();
	const stale = pending();
	const first = new AbortController();
	join.start(stale.sign, first.signal);
	first.abort();
	join.start(async () => grant("b"), new AbortController().signal);
	await settle();

	stale.reject(new Error("aborted"));
	await settle();
	expect(join.state.peek()).toEqual({ kind: "granted" });
	expect(connection.url.peek()?.href).toBe("https://relay.test/b");
});

test("a dial failure after the grant fails the join, and retrying redials the same relay", async () => {
	const { connection, join, urls } = harness();
	const first = new AbortController();
	join.start(async () => grant("a"), first.signal);
	await settle();

	const refused = new Error("connection closed");
	connection.error.set(refused);
	await settle();
	expect(join.state.peek()).toEqual({ kind: "failed", error: refused });

	// Retry
	first.abort();
	const retry = pending();
	join.start(retry.sign, new AbortController().signal);
	await settle();
	expect(join.state.peek()).toEqual({ kind: "pending" });
	retry.resolve(grant("a"));
	await settle();
	expect(join.state.peek()).toEqual({ kind: "granted" });
	// Cleared in between, so the connection dials the same URL afresh instead of staying given up.
	expect(urls).toEqual(["https://relay.test/a", undefined, "https://relay.test/a"]);

	// That dial failing is this attempt's failure.
	const again = new Error("connection closed");
	connection.error.set(again);
	await settle();
	expect(join.state.peek()).toEqual({ kind: "failed", error: again });
});

test("a wake after a sleep replaces the expired token without redialing", async () => {
	const clock = new Manual();
	const installed = clock.install();
	try {
		const { tokens, wake, join, urls } = harness();
		let signed = 0;
		const abort = new AbortController();
		join.start(async () => ({ ...grant("a"), token: `token-${++signed}`, lifetime: 600 }), abort.signal);
		await clock.advance(Duration.secs(5));
		expect(tokens.peek()).toEqual(["token-1"]);

		clock.suspend(Duration.secs(60 * 60));
		wake.set(1);
		await clock.advance(Duration.ZERO);
		expect(tokens.peek()).toEqual(["token-2"]);
		// Never cleared, and the connection only redials for a different href.
		expect(new Set(urls)).toEqual(new Set(["https://relay.test/a"]));
		abort.abort();
	} finally {
		installed.close();
	}
});

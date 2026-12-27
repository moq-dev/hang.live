import { afterEach, beforeEach, expect, test } from "bun:test";
import * as Clock from "@moq/clock";
import type * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import Settings from "../settings";
import { Logo } from "./logo";
import { StatusBanner, StatusPill } from "./status";

function fake() {
	// Count from before mount so a permanent subscription in either the logo or the pill is visible.
	const probe = new Signal<Moq.Connection.Probe | undefined>(undefined);
	let observers = 0;
	const subscribe = probe.subscribe.bind(probe);
	probe.subscribe = (listener) => {
		observers++;
		const unsubscribe = subscribe(listener);
		return () => {
			observers--;
			unsubscribe();
		};
	};
	return {
		status: new Signal<Moq.Connection.Status>("disconnected"),
		transport: new Signal<Moq.Connection.Transport | undefined>(undefined),
		liveness: new Signal<Moq.Connection.Liveness | undefined>(undefined),
		failure: new Signal<Error | undefined>(undefined),
		error: new Signal<Error | undefined>(undefined),
		probe,
		get observers() {
			return observers;
		},
		retries: 0,
		retry() {
			this.retries++;
		},
	};
}

let connection: ReturnType<typeof fake>;
let root: HTMLElement;
let dispose: () => void;

beforeEach(() => {
	connection = fake();
	root = document.createElement("div");
	document.body.append(root);
	dispose = render(
		() => (
			<>
				<Logo connection={connection} />
				<StatusPill connection={connection} />
				<StatusBanner connection={connection} retry={() => connection.retry()} />
			</>
		),
		root,
	);
});
afterEach(() => {
	dispose();
	root.remove();
	Settings.debug.tracks.set(false);
});

// Signals notify in a microtask.
async function settle() {
	await Clock.yieldNow();
	flush();
}
const button = (name: string) => [...root.querySelectorAll("button")].find((el) => el.textContent?.includes(name));

// What the visitor sees: the logo, the pill, the banner, and any button that dials again.
function shown() {
	return {
		logo: [...root.querySelectorAll("img")].map((img) => img.alt).join(" "),
		pill: button("Inspect MoQ")?.textContent?.replace(", Inspect MoQ", ""),
		banner: root.querySelector('[role="alert"] span:nth-of-type(2)')?.textContent ?? undefined,
		retry: button("Retry")?.textContent ?? undefined,
	};
}

test("the first dial never reads as live or as a failure", async () => {
	const connecting = { logo: "hang", pill: "Connecting…", banner: undefined, retry: undefined };
	// Waiting for a grant, with no relay to dial yet.
	expect(shown()).toEqual(connecting);
	connection.status.set("connecting");
	await settle();
	expect(shown()).toEqual(connecting);
});

test("a live connection names its transport and round trip, and stops claiming either once stalled", async () => {
	connection.status.set("connected");
	connection.transport.set("webtransport");
	await settle();
	expect(shown()).toEqual({ logo: "hang live", pill: "QUIC", banner: undefined, retry: undefined });

	Settings.debug.tracks.set(true);
	await settle();
	connection.probe.set({ rtt: Clock.Duration.millis(33.6) });
	await settle();
	expect(shown().pill).toBe("QUIC34 ms");

	connection.transport.set("websocket");
	connection.liveness.set("live");
	await settle();
	expect(shown().pill).toBe("WS34 ms");

	connection.liveness.set("stale");
	await settle();
	expect(shown()).toEqual({ logo: "hang live", pill: "Connection stalled…", banner: undefined, retry: undefined });
});

test("an outage offers a retry only between dials, and never the failure banner", async () => {
	connection.failure.set(new Error("connection closed"));
	await settle();
	const waiting = { logo: "hang offline", pill: "Reconnecting…", banner: undefined, retry: "Retry now" };
	expect(shown()).toEqual(waiting);
	button("Retry now")?.click();
	expect(connection.retries).toBe(1);

	connection.status.set("connecting");
	await settle();
	expect(shown()).toEqual({ ...waiting, retry: undefined });
});

test("a connection that gave up says why, and dials again on request", async () => {
	connection.error.set(new Error("handshake refused"));
	await settle();
	expect(shown()).toEqual({
		logo: "hang offline",
		pill: "Offline",
		banner: "Couldn't connect to this hang: handshake refused",
		retry: "Retry",
	});
	button("Retry")?.click();
	expect(connection.retries).toBe(1);

	// As a dropped WebTransport session may leave it.
	connection.error.set(new Error());
	await settle();
	expect(shown().banner).toBe("Couldn't connect to this hang: the connection failed");

	connection.error.set(undefined);
	connection.status.set("connecting");
	await settle();
	expect(shown()).toEqual({ logo: "hang", pill: "Connecting…", banner: undefined, retry: undefined });
});

test("the pill does not observe relay PROBE while Inspect MoQ is off", async () => {
	await settle();
	expect(connection.observers).toBe(0);
	button("Inspect MoQ")?.click();
	await settle();
	expect(connection.observers).toBe(1);
	button("Inspect MoQ")?.click();
	await settle();
	expect(connection.observers).toBe(0);
});

test("the pill toggles Inspect MoQ", () => {
	button("Inspect MoQ")?.click();
	expect(Settings.debug.tracks.peek()).toBe(true);
	button("Inspect MoQ")?.click();
	expect(Settings.debug.tracks.peek()).toBe(false);
});

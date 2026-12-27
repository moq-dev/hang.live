import { afterEach, beforeEach, expect, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import Settings from "../settings";
import type { Broadcast } from "./broadcast";
import { Debug, NetworkDebug } from "./debug";

async function flush() {
	for (let i = 0; i < 30; i++) await Promise.resolve();
}

let clock: Manual;
let installed: Clock.Installed;
beforeEach(() => {
	clock = new Manual();
	installed = clock.install();
});
afterEach(() => {
	Settings.debug.tracks.set(false);
	installed.close();
});

// Only what the overlay reads of a local tile, counting each read of the connection.
function tile() {
	const reads = { count: 0 };
	const observed = {
		peek: () => {
			reads.count++;
			return undefined;
		},
		subscribe: () => {
			reads.count++;
			return () => {};
		},
	};
	const broadcast = {
		path: "me/camera.hang",
		source: {
			role: "publish",
			name: new Signal(Moq.Path.from("me/camera.hang")),
			connection: { probe: observed, sample: observed },
			broadcast: { out: { renditions: new Signal(new Map()) } },
		},
		overlay: () => () => {},
	} as unknown as Broadcast;
	return { broadcast, reads };
}

test("a tile observes and draws nothing until Inspect MoQ is on, and again once it is off", async () => {
	const { broadcast, reads } = tile();
	const debug = new Debug(broadcast);
	const idle = async () => {
		const before = reads.count;
		await clock.advance(Clock.Duration.secs(2));
		return reads.count === before;
	};
	try {
		await flush();
		expect(await idle()).toBe(true);
		expect(reads.count).toBe(0);
		expect(document.querySelector("button")).toBeNull();

		Settings.debug.tracks.set(true);
		await flush();
		expect(await idle()).toBe(false);
		expect(document.querySelector("button")).not.toBeNull();

		Settings.debug.tracks.set(false);
		await flush();
		expect(await idle()).toBe(true);
		expect(document.querySelector("button")).toBeNull();
	} finally {
		debug.close();
	}
});

test("the evidence describes the grade and opens without a mouse", async () => {
	Settings.debug.tracks.set(true);
	const debug = new Debug(tile().broadcast);
	try {
		await flush();
		const pill = document.querySelector("button");
		if (!pill) throw new Error("missing grade");
		const list = document.getElementById(pill.getAttribute("aria-describedby") ?? "");
		if (!list) throw new Error("missing evidence");
		expect(pill.textContent).toContain("Your tile health: ");
		expect(list.textContent).toContain("round trip");
		expect(list.hidden).toBe(true);

		pill.click();
		await flush();
		expect(list.hidden).toBe(false);
		expect(pill.ariaExpanded).toBe("true");

		pill.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		await flush();
		expect(list.hidden).toBe(true);
	} finally {
		debug.close();
	}
});

test("a context menu restores the health control after a drag", async () => {
	Settings.debug.tracks.set(true);
	const debug = new Debug(tile().broadcast);
	try {
		await flush();
		const pill = document.querySelector("button");
		if (!pill?.parentElement) throw new Error("missing health control");
		const wrapper = pill.parentElement;

		window.dispatchEvent(new MouseEvent("mousedown"));
		expect(wrapper.style.pointerEvents).toBe("none");
		window.dispatchEvent(new MouseEvent("contextmenu"));
		expect(wrapper.style.pointerEvents).toBe("");
	} finally {
		debug.close();
	}
});

const ms = Clock.Duration.millis;

// A connection's observable state, reading `stats` on demand as a WebSocket one does.
function network(stats: Moq.Connection.Stats = {}) {
	const connection = {
		status: new Signal<Moq.Connection.Status>("connected"),
		transport: new Signal<Moq.Connection.Transport | undefined>("websocket"),
		liveness: new Signal<Moq.Connection.Liveness | undefined>("live"),
		probe: new Signal<Moq.Connection.Probe | undefined>({ rtt: ms(32), estimatedRecvRate: 5_000_000 }),
		sample: new Signal<Moq.Connection.Sample | undefined>(undefined),
		viewers: new Signal(undefined),
		reads: 0,
		stats: async () => {
			connection.reads++;
			return stats;
		},
	};
	return connection;
}

// Only what the overlay reads of a tile we receive.
function received() {
	const connection = network();
	const video = {
		catalog: new Signal({ renditions: { "video/hd": { codec: "avc1.64", codedWidth: 1280, codedHeight: 720 } } }),
		active: new Signal<string | undefined>("video/hd"),
		error: new Signal<Error | undefined>(undefined),
		stats: new Signal({ frames: 0, bytes: 0, late: 0, stalls: 0, stalled: ms(0) }),
		target: new Signal(undefined),
	};
	const audio = {
		catalog: new Signal(undefined),
		active: new Signal<string | undefined>(undefined),
		error: new Signal<Error | undefined>(undefined),
		stats: new Signal(undefined),
		jitter: new Signal(undefined),
	};
	const broadcast = {
		path: "bob/camera.hang",
		source: {
			role: "watch",
			name: Moq.Path.from("bob/camera.hang"),
			connection,
			delay: new Signal(ms(52)),
			grant: new Signal(undefined),
			user: { name: new Signal(undefined) },
			feedback: () => ({ "video/hd": { frames: 10 } }),
			video,
			audio,
		},
		overlay: () => () => {},
	};
	return { connection, debug: new Debug(broadcast as unknown as Broadcast) };
}

test("a remote tile shows its latency and what it receives", async () => {
	Settings.debug.tracks.set(true);
	const { connection, debug } = received();
	try {
		await flush();
		const text = () => document.body.textContent ?? "";
		expect(text()).toContain("buf 52 ms · ~68 ms live");
		expect(text()).toContain("hd avc1 1280x720");
		expect(text()).toContain("bob's tile health: ");

		connection.probe.set({ rtt: ms(100) });
		await clock.advance(ms(250));
		expect(text()).toContain("buf 52 ms · ~102 ms live");
		expect(text()).toContain("late 0 · stalls 0");
	} finally {
		debug.close();
	}
});

test("a remote tile claims no live latency until a round trip is measured", async () => {
	Settings.debug.tracks.set(true);
	const { connection, debug } = received();
	try {
		const text = () => document.body.textContent ?? "";
		for (const probe of [undefined, { rtt: undefined }, { rtt: ms(0) }]) {
			connection.probe.set({ rtt: ms(32) });
			await clock.advance(ms(250));
			expect(text()).toContain("buf 52 ms · ~68 ms live");

			connection.probe.set(probe);
			await clock.advance(ms(250));
			expect(text()).toContain("buf 52 ms");
			expect(text()).not.toContain("live");
		}
	} finally {
		debug.close();
	}
});

test("the demo game's tile gets no overlay", async () => {
	Settings.debug.tracks.set(true);
	const debug = new Debug({ path: "game", source: { role: "game" } } as unknown as Broadcast);
	try {
		await flush();
		expect(document.querySelector("button")).toBeNull();
	} finally {
		debug.close();
	}
});

test("the room's panel counts credit stalls over WebSocket and loss over WebTransport", async () => {
	const connection = network({ creditStalls: 3, creditStalled: ms(120) });
	const debug = new NetworkDebug(connection as unknown as Moq.Connection, document.body);
	try {
		await clock.advance(Clock.Duration.secs(1));
		expect(connection.reads).toBe(0);

		Settings.debug.tracks.set(true);
		await flush();
		await clock.advance(ms(250));
		await flush();
		const text = () => document.body.textContent ?? "";
		expect(text()).toContain("WebSocket / QMux · live · datagram-capable");
		expect(text()).toContain("credit stalls 3 (120 ms)");
		expect(text()).not.toContain("lost");

		connection.liveness.set("stale");
		await flush();
		expect(text()).toContain("WebSocket / QMux · stale · datagram-capable");

		// QMux 00 has neither liveness probes nor datagrams.
		connection.liveness.set(undefined);
		await flush();
		expect(text()).toContain("WebSocket / QMux · no datagrams");

		connection.transport.set("webtransport");
		connection.sample.set({
			at: Clock.now(),
			estimatedSendRate: 2_000_000,
			packetsLost: 7,
			bytesLost: 9_000,
		});
		const { reads } = connection;
		await flush();
		await clock.advance(ms(250));
		await flush();
		expect(text()).toContain("WebTransport / QUIC · datagram-capable");
		expect(text()).toContain("uplink 2.0 Mbps");
		expect(text()).toContain("lost 7 packets · 9 kB");
		expect(text()).not.toContain("credit stalls");
		// A running sample needs no reading of our own.
		expect(connection.reads).toBe(reads);
	} finally {
		debug.close();
	}
});

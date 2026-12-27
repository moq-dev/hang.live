import { afterEach, beforeEach, expect, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import * as Catalog from "@moq/hang/catalog";
import * as Moq from "@moq/net";
import { Effect, Signal } from "@moq/signals";
import Settings from "../settings";
import type { Broadcast } from "./broadcast";
import { Debug, NetworkDebug } from "./debug";
import { diagnostics, latency, wallDelta } from "./diagnostics";
import { Video } from "./video";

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
		url: new Signal<URL | undefined>(new URL("https://relay.example/hang/secret-room?jwt=eyJhbGciOi.pay.sig")),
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
function received(role: "watch" | "game", connection = network()) {
	const video = {
		catalog: new Signal({ renditions: { "video/hd": { codec: "avc1.64", codedWidth: 1280, codedHeight: 720 } } }),
		active: new Signal<string | undefined>("video/hd"),
		error: new Signal<Error | undefined>(undefined),
		stats: new Signal({ frames: 0, bytes: 0, late: 0, stalls: 0, stalled: ms(0) }),
		...(role === "watch" && { target: new Signal(undefined) }),
	};
	const audio = {
		catalog: new Signal(undefined),
		active: new Signal<string | undefined>(undefined),
		error: new Signal<Error | undefined>(undefined),
		stats: new Signal(undefined),
		jitter: new Signal(undefined),
	};
	const broadcast = {
		path: role === "game" ? "game" : "bob/camera.hang",
		source: {
			role,
			name: Moq.Path.from("bob/camera.hang"),
			connection,
			delay: new Signal(ms(52)),
			grant: new Signal(undefined),
			user: { name: new Signal(undefined) },
			feedback: () => ({ "video/hd": { frames: 10 } }),
			video,
			audio,
		},
		video: { wallDeltaMs: undefined as number | undefined },
		overlay: () => () => {},
	};
	return { broadcast, connection, debug: new Debug(broadcast as unknown as Broadcast) };
}

test("latency compares no clocks, and shows a wall-clock estimate only when it agrees", () => {
	const floor = { playoutDelayMs: 52, liveMs: 68 };
	expect(latency(ms(52), ms(32), undefined)).toEqual(floor);
	// Within [rtt/2, rtt/2 + delay + 1000 ms], inclusive.
	for (const delta of [16, 90, 1068]) {
		expect(latency(ms(52), ms(32), delta)).toEqual({ ...floor, estimatedWallDeltaMs: delta });
	}
	// Faster than light, or a clock seconds apart.
	for (const delta of [-500, 15.9, 1068.1, 60_000]) expect(latency(ms(52), ms(32), delta)).toEqual(floor);
	// Without a round trip nothing can vouch for the estimate.
	for (const rtt of [undefined, ms(0)]) expect(latency(ms(52), rtt, 90)).toEqual({ playoutDelayMs: 52 });
});

// The catalog clock whose PTS zero is the test clock's time now.
const mapping = () => ({
	wall: Catalog.u53((Clock.wall().asUnixMillis() - Catalog.MOQ_EPOCH_UNIX_MILLIS) * 1000),
	timescale: 1_000_000,
});

test("a frame names no wall time under a timestamp or mapping out of range", async () => {
	const origin = mapping();
	await clock.advance(ms(100));
	expect(wallDelta(origin, 40_000.7)).toBe(60);
	expect(wallDelta(origin, 140_000)).toBe(-40);
	expect(wallDelta(origin, -1)).toBeUndefined();
	expect(wallDelta(origin, Number.NaN)).toBeUndefined();
	expect(wallDelta({ wall: Catalog.u53(Number.MAX_SAFE_INTEGER), timescale: 1_000_000 }, 40_000)).toBeUndefined();
});

test("a frame's age is measured when it is uploaded, and never again", async () => {
	const signals = new Effect();
	const frame = new Signal<{ timestamp: number } | undefined>(undefined);
	const gl = new Proxy({}, { get: (_, name) => (name === "createTexture" ? () => ({}) : () => {}) });
	const context = new Signal<unknown>({ gl });
	const video = new Video({
		signals,
		canvas: { context },
		bounds: new Signal({ size: { x: 128, y: 128 } }),
		source: {
			role: "game",
			video: { frame, display: new Signal(undefined) },
			catalog: new Signal({ sync: { clock: mapping() } }),
		},
	} as unknown as Broadcast);
	try {
		await clock.advance(ms(100));
		frame.set({ timestamp: 40_000 });
		await flush();
		expect(video.wallDeltaMs).toBe(60);

		// A screen share's frame stays up for seconds, through a GL context that uploads it again.
		await clock.advance(Clock.Duration.secs(3));
		context.set(undefined);
		await flush();
		context.set({ gl });
		await flush();
		expect(video.wallDeltaMs).toBe(60);

		frame.set({ timestamp: 3_030_000 });
		await flush();
		expect(video.wallDeltaMs).toBe(70);

		frame.set(undefined);
		await flush();
		expect(video.wallDeltaMs).toBeUndefined();
	} finally {
		signals.close();
	}
});

test("remote and game tiles show their latency and what they receive", async () => {
	Settings.debug.tracks.set(true);
	for (const role of ["watch", "game"] as const) {
		const { broadcast, connection, debug } = received(role);
		try {
			await flush();
			const text = () => document.body.textContent ?? "";
			expect(text()).toContain("buf 52 ms · ~68 ms live");
			expect(text()).toContain("hd avc1 1280x720");
			expect(text()).toContain(role === "game" ? "MoQ Boy's tile health: " : "bob's tile health: ");
			expect(text()).not.toContain("wall clock");

			// A press opens the evidence without taking the keyboard from a game being played.
			const pill = document.querySelector("button");
			const kept = !pill?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
			expect(kept).toBe(role === "game");

			broadcast.video.wallDeltaMs = 95;
			await clock.advance(ms(250));
			expect(text()).toContain("est. ~95 ms (wall clock)");
			expect(text()).toContain("late 0 · stalls 0");

			broadcast.video.wallDeltaMs = 60_000;
			connection.probe.set({ rtt: ms(100) });
			await clock.advance(ms(250));
			expect(text()).toContain("buf 52 ms · ~102 ms live");
			expect(text()).not.toContain("wall clock");
		} finally {
			debug.close();
			await flush();
		}
	}
});

test("the room's panel counts credit stalls over WebSocket and loss over WebTransport", async () => {
	const connection = network({ creditStalls: 3, creditStalled: ms(120) });
	const debug = new NetworkDebug(connection as unknown as Moq.Connection, [], document.body);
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

test("diagnostics carry every tile's measurements but no token or room", async () => {
	Settings.debug.tracks.set(true);
	const bob = received("watch");
	const game = received("game", network({ creditStalls: 1 }));
	try {
		await flush();
		const { video } = bob.broadcast.source;
		video.error.set(
			new Error(
				"GET https://user:pw@relay.example/hang/secret-room?jwt=eyJhbGciOi.pay.sig failed: jwt=abc, eyJx.y.z",
			),
		);
		bob.broadcast.video.wallDeltaMs = 95;
		game.broadcast.video.wallDeltaMs = 60_000;
		const tiles = [bob, game].flatMap(({ debug }) => debug.tile() ?? []);
		const connection = network({ creditStalls: 3, creditStalled: ms(120) });
		const text = await diagnostics(connection as unknown as Moq.Connection, tiles);
		for (const secret of ["eyJ", "secret-room", "abc", "pw", "?"]) expect(text).not.toContain(secret);

		const parsed = JSON.parse(text);
		expect(parsed.userAgent).toBe(navigator.userAgent);
		expect(parsed.connection).toEqual({
			relay: "relay.example",
			status: "connected",
			transport: "websocket",
			liveness: "live",
			datagrams: true,
			probe: { rttMs: 32, estimatedRecvRate: 5_000_000 },
			stats: { creditStalls: 3, creditStalledMs: 120 },
		});
		expect(parsed.tiles).toMatchObject([
			{
				role: "watch",
				playoutDelayMs: 52,
				estimatedWallDeltaMs: 95,
				video: {
					rendition: "video/hd",
					error: "GET https://relay.example failed: jwt=[redacted], [redacted]",
				},
				health: { verdict: "healthy", transport: { evidence: [{ input: "rtt", value: 32 }] } },
			},
			{ role: "game", playoutDelayMs: 52, connection: { stats: { creditStalls: 1 } } },
		]);
		expect(parsed.tiles[0]).not.toHaveProperty("connection");
		expect(parsed.tiles[1]).not.toHaveProperty("estimatedWallDeltaMs");

		Settings.debug.tracks.set(false);
		await flush();
		expect(bob.debug.tile()).toBeUndefined();
	} finally {
		bob.debug.close();
		game.debug.close();
	}
});

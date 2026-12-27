/** What Inspect MoQ measures of latency and transport, and the snapshot of it a visitor can share. */

import * as Clock from "@moq/clock";
import { Health } from "@moq/hang";
import * as Catalog from "@moq/hang/catalog";
import type * as Moq from "@moq/net";
import type { Getter } from "@moq/signals";

// How far past the measured delay a wall-clock estimate may land, in milliseconds. Two clocks further apart than
// this say more about each other than about the stream.
const SKEW = 1000;

/**
 * Milliseconds since the publisher's wall clock read the time `timestamp`, a frame's own in microseconds, is mapped
 * to. Off by however far the two clocks disagree, so negative when theirs runs ahead. Undefined for a time or a
 * mapping that names no wall time, which a peer is free to send.
 */
export function wallDelta(clock: Catalog.Clock, timestamp: number): number | undefined {
	const pts = Math.floor(timestamp);
	if (pts < 0 || !Number.isSafeInteger(pts)) return undefined;
	try {
		return Clock.wall().asUnixMillis() - Catalog.wallClockTime(clock, pts, 1_000_000).asUnixMillis();
	} catch (err) {
		if (err instanceof RangeError) return undefined;
		throw err;
	}
}

/** How far a tile trails its publisher, in milliseconds. */
interface Latency {
	/** The playout buffer. */
	playoutDelayMs: number;
	/** Half a round trip plus the playout buffer, once there is a round trip. Compares no clocks. */
	liveMs?: number;
	/** The newest frame's age by its publisher's wall clock, only while the measurements above make it plausible. */
	estimatedWallDeltaMs?: number;
}

/** Measure a tile by its playout `delay`, its connection's round trip, and its newest frame's `wallDelta`. */
export function latency(
	delay: Clock.Duration,
	rtt: Clock.Duration | undefined,
	wallDeltaMs: number | undefined,
): Latency {
	const playoutDelayMs = delay.asMillis();
	// A round trip of zero is one nobody measured.
	if (!rtt || rtt.isZero()) return { playoutDelayMs };

	const oneWay = rtt.asMillis() / 2;
	const liveMs = oneWay + playoutDelayMs;
	const plausible = wallDeltaMs !== undefined && wallDeltaMs >= oneWay && wallDeltaMs <= liveMs + SKEW;
	return { playoutDelayMs, liveMs, ...(plausible && { estimatedWallDeltaMs: wallDeltaMs }) };
}

/** What the diagnostics read of a connection. */
export type Link = Pick<Moq.Connection, "url" | "status" | "transport" | "liveness" | "stats"> & {
	[K in "probe" | "sample"]: Pick<Moq.Connection[K], "peek">;
};

/**
 * Whether the transport version supports datagrams. QMux added both liveness probes and datagrams
 * in 01. A peer can still decline datagrams, so this is for display only, never gating subscriptions.
 */
export function datagrams(
	transport: Moq.Connection.Transport | undefined,
	liveness: Moq.Connection.Liveness | undefined,
): boolean {
	return transport === "webtransport" || (transport === "websocket" && liveness !== undefined);
}

/** The connection's own counters: its running sample, or a fresh reading where it takes none, as over WebSocket. */
export async function counters(connection: Pick<Link, "sample" | "stats">): Promise<Moq.Connection.Stats | undefined> {
	return connection.sample.peek() ?? (await connection.stats());
}

// The relay's name without its URL, whose path names the room and whose query can hold a token.
async function link(connection: Link) {
	const probe = connection.probe.peek();
	const stats = await counters(connection);
	const transport = connection.transport.peek();
	const liveness = connection.liveness.peek();
	return {
		relay: connection.url.peek()?.hostname,
		status: connection.status.peek(),
		transport,
		liveness,
		datagrams: datagrams(transport, liveness),
		probe: probe && { rttMs: probe.rtt?.asMillis(), estimatedRecvRate: probe.estimatedRecvRate },
		stats: stats && {
			rttMs: stats.rtt?.asMillis(),
			estimatedSendRate: stats.estimatedSendRate,
			bytesSent: stats.bytesSent,
			bytesReceived: stats.bytesReceived,
			bytesLost: stats.bytesLost,
			packetsSent: stats.packetsSent,
			packetsReceived: stats.packetsReceived,
			packetsLost: stats.packetsLost,
			creditStalls: stats.creditStalls,
			creditStalledMs: stats.creditStalled?.asMillis(),
			datagramsUnrouted: stats.datagramsUnrouted,
		},
	};
}

/** What the diagnostics read of one of a remote tile's media kinds. */
interface Media {
	active: Getter<string | undefined>;
	error: Getter<Error | undefined>;
}

/** A tile to describe. */
export interface Tile {
	role: "publish" | "watch" | "game";
	health: Health.Health;
	/** What a tile we receive is playing. */
	playback?: { latency: Latency; video: Media; audio: Media };
	/** The tile's connection, when it isn't the room's. */
	connection?: Link;
}

// Errors quote what failed, which can be a URL that names the room or carries its token.
function redact(message: string): string {
	return message
		.replace(/\b((?:https?|wss?):\/\/)(?:[^\s/?#'"@]*@)?([^\s/?#'"]+)[^\s'"]*/gi, "$1$2")
		.replace(/\b(jwt|token)=[^\s&'",]+/gi, "$1=[redacted]")
		.replace(/\beyJ[\w-]+(?:\.[\w-]+)*/g, "[redacted]");
}

async function describe({ role, health, playback, connection }: Tile) {
	const media = ({ active, error }: Media) => {
		const failure = error.peek();
		return { rendition: active.peek(), error: failure && redact(failure.message) };
	};
	return {
		role,
		...playback?.latency,
		video: playback && media(playback.video),
		audio: playback && media(playback.audio),
		health: Health.toJSON(health),
		connection: connection && (await link(connection)),
	};
}

/**
 * The room's connection and tiles as JSON to paste into a bug report. It holds no token and no room name: relays
 * appear by hostname alone.
 */
export async function diagnostics(connection: Link, tiles: Tile[]): Promise<string> {
	const snapshot = {
		unixMs: Clock.wall().asUnixMillis(),
		userAgent: navigator.userAgent,
		connection: await link(connection),
		tiles: await Promise.all(tiles.map(describe)),
	};
	return JSON.stringify(snapshot, null, "\t");
}

import { afterEach, beforeEach, expect, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import type { Echo, Stats } from "@moq/hang";
import type * as Catalog from "@moq/hang/catalog";
import * as Moq from "@moq/net";
import type { RenditionInfo } from "@moq/publish";
import { Effect, Signal } from "@moq/signals";
import { cause, evidence, grade } from "./health";

const name = Moq.Path.from("alice/camera.hang");
let clock: Manual;
let installed: Clock.Installed;
beforeEach(() => {
	clock = new Manual();
	installed = clock.install();
});
afterEach(() => installed.close());

const second = Clock.Duration.secs(1);

// Counts who observes a connection signal, since observing is what asks the relay for updates.
class Observed<T> {
	observers = 0;
	value: T;
	constructor(value: T) {
		this.value = value;
	}
	peek = () => this.value;
	subscribe = () => {
		this.observers++;
		return () => {
			this.observers--;
		};
	};
}

function link() {
	return {
		probe: new Observed<Moq.Connection.Probe | undefined>({ rtt: Clock.Duration.millis(20) }),
		sample: new Observed<Moq.Connection.Sample | undefined>(undefined),
	};
}

test("a remote tile degrades on its own late frames, recovers, and stops with its effect", async () => {
	const connection = link();
	const effect = new Effect();
	let video: Echo.RenditionInput = { frames: 1000, late: 500 };
	let reads = 0;
	const health = grade(effect, {
		role: "watch",
		name,
		connection,
		feedback: () => {
			reads++;
			return { "video/hd": video };
		},
	});
	expect(connection.probe.observers).toBe(1);
	expect(connection.sample.observers).toBe(0);
	// Lateness from before grading began is not held against the tile.
	expect(health.peek().verdict).toBe("healthy");

	video = { frames: 1100, late: 502 };
	await clock.advance(second);
	expect(health.peek().verdict).toBe("degraded");
	expect(cause(health.peek())).toEqual({
		subject: "video/hd",
		label: "late frames",
		value: "2.0%",
		verdict: "degraded",
	});

	video = { frames: 1200, late: 502 };
	await clock.advance(second);
	expect(health.peek().verdict).toBe("healthy");
	expect(cause(health.peek())).toBeUndefined();

	effect.close();
	const before = reads;
	await clock.advance(second);
	expect(reads).toBe(before);
	expect(connection.probe.observers).toBe(0);
});

test("a local tile is graded on the listed renditions and the sending connection", async () => {
	const connection = link();
	const effect = new Effect();
	const stats = new Signal<Stats.RenditionInput | undefined>({ frames: 0, skipped: 0 });
	const config = {} as Catalog.VideoConfig;
	const renditions = new Map<string, RenditionInfo>([
		["video/hd", { name: "video/hd", kind: "video", config: new Signal(config), stats }],
		["video/sd", { name: "video/sd", kind: "video", config: new Signal(undefined), stats }],
	]);
	const health = grade(effect, {
		role: "publish",
		name: new Signal(name),
		connection,
		broadcast: { out: { renditions: new Signal(renditions) } },
	});
	expect([connection.probe.observers, connection.sample.observers]).toEqual([1, 1]);

	const sample = (bytesSent: number, bytesLost: number) => {
		connection.sample.value = { at: Clock.now(), bytesSent, bytesLost, estimatedSendRate: 800_000 };
	};
	sample(0, 0);
	await clock.advance(second);
	sample(100_000, 50_000);
	stats.set({ frames: 30, skipped: 0 });
	await clock.advance(second);
	expect(Object.keys(health.peek().renditions)).toEqual(["video/hd"]);
	expect(health.peek().verdict).toBe("unhealthy");
	expect(evidence(health.peek()).map(({ subject, label, value }) => [subject, label, value])).toEqual([
		["connection", "round trip", "20 ms"],
		["connection", "bytes lost", "50%"],
		["connection", "send headroom", "1.0x"],
		["video/hd", "frames skipped", "0.0%"],
	]);

	effect.close();
	expect([connection.probe.observers, connection.sample.observers]).toEqual([0, 0]);
});

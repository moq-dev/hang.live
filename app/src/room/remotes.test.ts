import { afterEach, beforeEach, expect, test } from "bun:test";
import * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import { Remotes } from "./remotes";

let origin: Moq.Origin.Producer;
let source: Signal<Moq.Origin.Reader | undefined>;
let identity: Signal<Moq.Path.Valid | undefined>;
let enabled: Signal<boolean>;
let remotes: Remotes;
// The user name each watched broadcast carries, by path, and every watch started or stopped.
let watched: Map<string, Signal<string | undefined>>;
let log: string[];

beforeEach(() => {
	origin = new Moq.Origin.Producer();
	source = new Signal<Moq.Origin.Reader | undefined>(origin.consume());
	identity = new Signal<Moq.Path.Valid | undefined>(Moq.Path.from("me"));
	enabled = new Signal(true);
	watched = new Map();
	log = [];
	remotes = new Remotes({
		origin: source,
		identity,
		enabled,
		watch: (effect, path) => {
			// Space refuses a second tile for a path, so a new watch must follow the old one's cleanup.
			if (watched.has(path)) throw new Error(`already watched: ${path}`);
			const name = new Signal<string | undefined>(undefined);
			watched.set(path, name);
			log.push(`+${path}`);
			effect.cleanup(() => {
				watched.delete(path);
				log.push(`-${path}`);
			});
			return name;
		},
	});
});
afterEach(() => {
	remotes.close();
	origin.close();
});

const announce = (path: string) => origin.route(Moq.Path.from(path)).broadcast;

// Announcements and signals settle on microtasks, all of which run before the next task.
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

async function name(path: string, value: string | undefined) {
	await settle();
	const signal = watched.get(path);
	if (!signal) throw new Error(`not watched: ${path}`);
	signal.set(value);
}

async function names(): Promise<Record<string, string>> {
	await settle();
	return Object.fromEntries(remotes.names.peek());
}

// The watches started and stopped since the last call.
async function changes(): Promise<string[]> {
	await settle();
	return log.splice(0);
}

test("a participant sharing a screen is listed once, by name, and each broadcast is watched", async () => {
	const screen = announce("alice/screen");
	const camera = announce("alice/camera");
	await name("alice/camera", "Alice");
	expect(await names()).toEqual({ alice: "Alice" });
	expect((await changes()).sort()).toEqual(["+alice/camera", "+alice/screen"]);

	// Starting and stopping a share leaves the camera's tile alone.
	screen.close();
	expect(await names()).toEqual({ alice: "Alice" });
	const again = announce("alice/screen");
	expect(await names()).toEqual({ alice: "Alice" });
	expect(await changes()).toEqual(["-alice/screen", "+alice/screen"]);

	again.close();
	camera.close();
	expect(await names()).toEqual({});
	expect(watched.size).toBe(0);
});

test("a screen share alone lists its participant", async () => {
	const screen = announce("bob/screen");
	expect(await names()).toEqual({ bob: "bob" });
	screen.close();
	expect(await names()).toEqual({});
});

test("a participant goes by a short identity until named, then by their latest name", async () => {
	const key = "guest/0123456789abcdef";
	announce(`${key}/camera`);
	expect(await names()).toEqual({ [key]: "guest/01234567" });

	await name(`${key}/camera`, "Carol");
	expect(await names()).toEqual({ [key]: "Carol" });
	await name(`${key}/camera`, "Caroline");
	expect(await names()).toEqual({ [key]: "Caroline" });

	// A reconnect clears the metadata until the camera answers again.
	await name(`${key}/camera`, undefined);
	expect(await names()).toEqual({ [key]: "Caroline" });
});

test("others joining and leaving never restarts a participant's tiles", async () => {
	announce("a/camera");
	await name("a/camera", "Sam");
	const b = announce("b/camera");
	await name("b/camera", "Sam");
	expect(await names()).toEqual({ a: "Sam", b: "Sam" });
	b.close();
	expect(await names()).toEqual({ a: "Sam" });
	expect(await changes()).toEqual(["+a/camera", "+b/camera", "-b/camera"]);

	// Someone who returns starts over.
	announce("b/camera");
	expect(await names()).toEqual({ a: "Sam", b: "b" });
	expect(await changes()).toEqual(["+b/camera"]);
});

test("a camera announced under two aliases is watched once, moving when the first goes", async () => {
	const bare = announce("alice/camera");
	await name("alice/camera", "Alice");
	const alias = announce("alice/camera.hang");
	expect(await names()).toEqual({ alice: "Alice" });
	expect(await changes()).toEqual(["+alice/camera"]);

	bare.close();
	expect(await names()).toEqual({ alice: "Alice" });
	expect(await changes()).toEqual(["-alice/camera", "+alice/camera.hang"]);
	alias.close();
	expect(await names()).toEqual({});
});

test("we never list or watch ourselves, nor paths that are not a camera or screen", async () => {
	announce("me/camera");
	announce("me/screen");
	announce("alice/other");
	expect(await names()).toEqual({});
	expect(await changes()).toEqual([]);
});

test("leaving the room, a new origin, and closing each forget everyone", async () => {
	announce("alice/camera");
	expect(await names()).toEqual({ alice: "alice" });
	enabled.set(false);
	expect(await names()).toEqual({});
	enabled.set(true);
	expect(await names()).toEqual({ alice: "alice" });

	// The same person on a replaced origin is watched afresh.
	await changes();
	const next = new Moq.Origin.Producer();
	next.route(Moq.Path.from("alice/camera"));
	source.set(next.consume());
	expect(await names()).toEqual({ alice: "alice" });
	expect(await changes()).toEqual(["-alice/camera", "+alice/camera"]);

	remotes.close();
	expect(await names()).toEqual({});
	expect(watched.size).toBe(0);
	next.close();
});

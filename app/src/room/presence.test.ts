import { expect, test } from "bun:test";
import * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import { type Announcer, Presence } from "./presence";

// Records every announcement, in order.
function announcer(): Announcer & { said: string[] } {
	const said: string[] = [];
	return {
		said,
		joined: async (name) => void said.push(`joined ${name}`),
		left: async (name) => void said.push(`left ${name}`),
	};
}

const path = (value: string) => Moq.Path.from(value);

// Signal notifications are coalesced onto a microtask.
const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve));

test("a participant sharing a screen counts and announces once", async () => {
	const tts = announcer();
	const presence = new Presence(tts);

	const alice = new Signal<string | undefined>("Alice");
	presence.add(path("alice/camera"), alice);
	presence.add(path("alice/screen"), new Signal<string | undefined>("Alice's Screen (screen)"));
	await flush();
	expect(presence.count.peek()).toBe(1);

	// Stopping the share leaves Alice in the room.
	presence.remove(path("alice/screen"));
	expect(presence.count.peek()).toBe(1);

	presence.remove(path("alice/camera"));
	expect(presence.count.peek()).toBe(0);
	expect(tts.said).toEqual(["joined Alice", "left Alice"]);
});

test("a screen share alone names nobody", async () => {
	const tts = announcer();
	const presence = new Presence(tts);

	presence.add(path("bob/screen"), new Signal<string | undefined>("Bob's Screen (screen)"));
	await flush();
	expect(presence.count.peek()).toBe(1);
	presence.remove(path("bob/screen"));
	expect(tts.said).toEqual([]);
});

test("the join waits for a name, and renames never announce again", async () => {
	const tts = announcer();
	const presence = new Presence(tts);

	const name = new Signal<string | undefined>(undefined);
	presence.add(path("guest/1/camera.hang"), name);
	await flush();
	expect(tts.said).toEqual([]);

	name.set("");
	await flush();
	expect(tts.said).toEqual([]);

	name.set("Carol");
	await flush();
	name.set("Caroline");
	await flush();
	name.set(undefined);
	await flush();
	expect(tts.said).toEqual(["joined Carol"]);

	// The leave uses the latest name.
	presence.remove(path("guest/1/camera.hang"));
	expect(tts.said).toEqual(["joined Carol", "left Caroline"]);
});

test("a participant gone before naming itself is never announced", async () => {
	const tts = announcer();
	const presence = new Presence(tts);

	const name = new Signal<string | undefined>(undefined);
	presence.add(path("dave/camera"), name);
	await flush();
	presence.remove(path("dave/camera"));
	name.set("Dave");
	await flush();
	expect(tts.said).toEqual([]);
	expect(presence.count.peek()).toBe(0);
});

test("several participants join and leave independently", async () => {
	const tts = announcer();
	const presence = new Presence(tts);

	presence.add(path("a/camera"), new Signal<string | undefined>("A"));
	presence.add(path("b/camera"), new Signal<string | undefined>("B"));
	presence.add(path("b/screen"), new Signal<string | undefined>("B's Screen (screen)"));
	presence.add(path("c/camera"), new Signal<string | undefined>("C"));
	await flush();
	expect(presence.count.peek()).toBe(3);

	presence.remove(path("b/camera"));
	expect(presence.count.peek()).toBe(3);
	presence.remove(path("b/screen"));
	presence.remove(path("a/camera"));
	expect(presence.count.peek()).toBe(1);

	// Leaving the room ourselves forgets the rest silently.
	presence.clear();
	expect(presence.count.peek()).toBe(0);
	expect(tts.said).toEqual(["joined A", "joined B", "joined C", "left B", "left A"]);
});

test("a path naming no participant is ignored", () => {
	const presence = new Presence(announcer());
	presence.add(path("camera"), new Signal<string | undefined>("X"));
	presence.add(path("x/notes"), new Signal<string | undefined>("X"));
	expect(presence.count.peek()).toBe(0);
});

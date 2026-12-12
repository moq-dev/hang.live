import { expect, test } from "bun:test";
import * as Moq from "@moq/net";
import { parse } from "@moq/room";
import { type Getter, Signal } from "@moq/signals";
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

// Room hands Presence each path already parsed, as these do.
function parsed(value: string) {
	const path = Moq.Path.from(value);
	const result = parse(path);
	if (!result) throw new Error(`not a room path: ${value}`);
	return [path, result] as const;
}
const add = (presence: Presence, value: string, name: Getter<string | undefined>) =>
	presence.add(...parsed(value), name);
const remove = (presence: Presence, value: string) => presence.remove(...parsed(value));

// Signal notifications are coalesced onto a microtask.
const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve));

test("a participant sharing a screen counts and announces once", async () => {
	const tts = announcer();
	const presence = new Presence(tts);

	const alice = new Signal<string | undefined>("Alice");
	add(presence, "alice/camera", alice);
	add(presence, "alice/screen", new Signal<string | undefined>("Alice's Screen (screen)"));
	await flush();
	expect(presence.count.peek()).toBe(1);

	// Stopping the share leaves Alice in the room.
	remove(presence, "alice/screen");
	expect(presence.count.peek()).toBe(1);

	remove(presence, "alice/camera");
	expect(presence.count.peek()).toBe(0);
	expect(tts.said).toEqual(["joined Alice", "left Alice"]);
});

test("a screen share alone names nobody", async () => {
	const tts = announcer();
	const presence = new Presence(tts);

	add(presence, "bob/screen", new Signal<string | undefined>("Bob's Screen (screen)"));
	await flush();
	expect(presence.count.peek()).toBe(1);
	remove(presence, "bob/screen");
	expect(tts.said).toEqual([]);
});

test("the join waits for a name, and renames never announce again", async () => {
	const tts = announcer();
	const presence = new Presence(tts);

	const name = new Signal<string | undefined>(undefined);
	add(presence, "guest/1/camera.hang", name);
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
	remove(presence, "guest/1/camera.hang");
	expect(tts.said).toEqual(["joined Carol", "left Caroline"]);
});

test("a participant gone before naming itself is never announced", async () => {
	const tts = announcer();
	const presence = new Presence(tts);

	const name = new Signal<string | undefined>(undefined);
	add(presence, "dave/camera", name);
	await flush();
	remove(presence, "dave/camera");
	name.set("Dave");
	await flush();
	expect(tts.said).toEqual([]);
	expect(presence.count.peek()).toBe(0);
});

test("several participants join and leave independently", async () => {
	const tts = announcer();
	const presence = new Presence(tts);

	add(presence, "a/camera", new Signal<string | undefined>("A"));
	add(presence, "b/camera", new Signal<string | undefined>("B"));
	add(presence, "b/screen", new Signal<string | undefined>("B's Screen (screen)"));
	add(presence, "c/camera", new Signal<string | undefined>("C"));
	await flush();
	expect(presence.count.peek()).toBe(3);

	remove(presence, "b/camera");
	expect(presence.count.peek()).toBe(3);
	remove(presence, "b/screen");
	remove(presence, "a/camera");
	expect(presence.count.peek()).toBe(1);

	// Leaving the room ourselves forgets the rest silently.
	presence.clear();
	expect(presence.count.peek()).toBe(0);
	expect(tts.said).toEqual(["joined A", "joined B", "joined C", "left B", "left A"]);
});

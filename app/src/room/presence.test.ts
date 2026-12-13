import { expect, test } from "bun:test";
import * as Moq from "@moq/net";
import { Paths } from "@moq/room";
import { Presence } from "./presence";

// Room hands Presence each path's identity as `@moq/room` parses it.
function identify(value: string) {
	const path = Moq.Path.from(value);
	const parsed = Paths.parse(path);
	if (!parsed) throw new Error(`not a room path: ${value}`);
	return [path, parsed.identity] as const;
}
const add = (presence: Presence, value: string) => presence.add(...identify(value));
const remove = (presence: Presence, value: string) => presence.remove(...identify(value));

test("a participant sharing a screen counts once", () => {
	const presence = new Presence();

	add(presence, "alice/camera");
	add(presence, "alice/screen");
	expect(presence.count.peek()).toBe(1);

	// Stopping the share leaves Alice in the room.
	remove(presence, "alice/screen");
	expect(presence.count.peek()).toBe(1);

	remove(presence, "alice/camera");
	expect(presence.count.peek()).toBe(0);
});

test("a screen share alone counts its participant", () => {
	const presence = new Presence();

	add(presence, "bob/screen");
	expect(presence.count.peek()).toBe(1);
	remove(presence, "bob/screen");
	expect(presence.count.peek()).toBe(0);
});

test("removing an unknown broadcast changes nothing", () => {
	const presence = new Presence();

	add(presence, "carol/camera");
	remove(presence, "carol/screen");
	remove(presence, "dave/camera");
	expect(presence.count.peek()).toBe(1);
});

test("several participants join and leave independently", () => {
	const presence = new Presence();

	add(presence, "a/camera");
	add(presence, "b/camera");
	add(presence, "b/screen");
	add(presence, "c/camera");
	expect(presence.count.peek()).toBe(3);

	remove(presence, "b/camera");
	expect(presence.count.peek()).toBe(3);
	remove(presence, "b/screen");
	remove(presence, "a/camera");
	expect(presence.count.peek()).toBe(1);

	// Leaving the room ourselves forgets the rest.
	presence.clear();
	expect(presence.count.peek()).toBe(0);
});

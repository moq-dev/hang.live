import { afterEach, beforeEach, expect, test } from "bun:test";
import * as Moq from "@moq/net";
import { Paths } from "@moq/room";
import { Signal } from "@moq/signals";
import { Presence } from "./presence";

let presence: Presence;
beforeEach(() => {
	presence = new Presence();
});
afterEach(() => presence.close());

// Room hands Presence each path's identity as `@moq/room` parses it, and only a camera's metadata names its user.
function add(value: string, name?: string): Signal<string | undefined> {
	const path = Moq.Path.from(value);
	const parsed = Paths.parse(path);
	if (!parsed) throw new Error(`not a room path: ${value}`);
	const signal = new Signal(name);
	presence.add(path, parsed.identity, signal);
	return signal;
}
const remove = (value: string) => presence.remove(Moq.Path.from(value));

// Signals settle on microtasks, all of which run before the next task.
async function names(): Promise<Record<string, string>> {
	await new Promise<void>((resolve) => setImmediate(resolve));
	return Object.fromEntries(presence.names.peek());
}

test("a participant sharing a screen is listed once, by name", async () => {
	add("alice/screen");
	add("alice/camera", "Alice");
	expect(await names()).toEqual({ alice: "Alice" });

	// Neither the order they arrive in nor stopping the share changes that.
	remove("alice/screen");
	expect(await names()).toEqual({ alice: "Alice" });
	add("alice/screen");
	expect(await names()).toEqual({ alice: "Alice" });

	remove("alice/screen");
	remove("alice/camera");
	expect(await names()).toEqual({});
});

test("a screen share alone lists its participant", async () => {
	add("bob/screen");
	expect(await names()).toEqual({ bob: "bob" });
	remove("bob/screen");
	expect(await names()).toEqual({});
});

test("a participant goes by a short identity until named, then by their latest name", async () => {
	const name = add("guest/0123456789abcdef/camera");
	const key = "guest/0123456789abcdef";
	expect(await names()).toEqual({ [key]: "guest/01234567" });

	name.set("Carol");
	expect(await names()).toEqual({ [key]: "Carol" });
	name.set("Caroline");
	expect(await names()).toEqual({ [key]: "Caroline" });
});

test("removing an unknown broadcast changes nothing", async () => {
	add("carol/camera", "Carol");
	remove("carol/screen");
	remove("dave/camera");
	expect(await names()).toEqual({ carol: "Carol" });
});

test("several participants join and leave independently", async () => {
	add("a/camera", "Sam");
	add("b/camera", "Sam");
	add("b/screen");
	add("c/camera", "Cat");
	expect(await names()).toEqual({ a: "Sam", b: "Sam", c: "Cat" });

	remove("b/camera");
	remove("a/camera");
	expect(await names()).toEqual({ b: "b", c: "Cat" });
	remove("b/screen");
	expect(await names()).toEqual({ c: "Cat" });

	// Leaving the room ourselves forgets the rest.
	presence.clear();
	expect(await names()).toEqual({});
});

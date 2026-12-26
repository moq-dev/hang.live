import { beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { onCleanup } from "solid-js";
import type { Canvas } from "./room/canvas";

// Stands in for the room page, which needs WebGL2, recording what mounts and in which order.
const events: string[] = [];
const canvases = new Set<Canvas>();
mock.module("./sup", () => ({
	Sup: (props: { canvas: Canvas; room: string }) => {
		// Read once, so a room swapped under a live page would go unrecorded.
		const { canvas, room } = props;
		canvases.add(canvas);
		events.push(`open ${room}`);
		onCleanup(() => events.push(`leave ${room}`));
		return document.createTextNode(`room ${room}`);
	},
}));

const page = document.createElement("div");
page.id = "hang";

// Follow a browser navigation to `path`, returning what the page then shows.
async function visit(path: string): Promise<string> {
	history.pushState({}, "", path);
	window.dispatchEvent(new PopStateEvent("popstate"));
	await new Promise((resolve) => queueMicrotask(() => queueMicrotask(() => resolve(undefined))));
	return page.textContent ?? "";
}

beforeAll(async () => {
	location.href = "https://hang.test/privacy";
	document.body.append(page);
	await import("./index");
});

beforeEach(async () => {
	await visit("/privacy");
	events.length = 0;
	canvases.clear();
});

test("a link opens the room its decoded name spells", async () => {
	expect(await visit("/@friends")).toContain("room friends");
	expect(events).toEqual(["open friends"]);
	// The same room, so nobody is thrown out of it.
	expect(await visit("/@%66riends")).toContain("room friends");
	expect(events).toEqual(["open friends"]);
	expect(await visit("/@my.room_1-x")).toContain("room my.room_1-x");
});

test("a name the Worker would refuse is not found", async () => {
	for (const path of ["/@", "/@%zz", "/@a/b", "/@a%2Fb", "/@a//b", "/@a%20b", "/@%2e%2e", `/@${"a".repeat(101)}`]) {
		expect(await visit(path)).toContain("404");
	}
	expect(events).toEqual([]);
});

test("switching rooms leaves the first before opening the second, on the same canvas", async () => {
	await visit("/@a");
	await visit("/@b");
	expect(events).toEqual(["open a", "leave a", "open b"]);
	expect(canvases.size).toBe(1);
});

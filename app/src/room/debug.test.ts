import { afterEach, beforeEach, expect, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import Settings from "../settings";
import type { Broadcast } from "./broadcast";
import { Debug } from "./debug";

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

import { afterEach, expect, mock, test } from "bun:test";
import * as Json from "@moq/json";
import * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";

// Exercise the real Home, favorite cards, and preview rosters without API or relay I/O.
const origin = new Moq.Origin.Producer();
const authenticated = new Signal(true);
let favorites = [
	{ room: "room", created_at: 0 },
	{ room: "roommate", created_at: 0 },
];
// The next API calls fail when set: a thrown network error or a non-OK response.
type Failure = "throw" | "status";
let failAll: Failure | undefined;
let failRemove: Failure | undefined;
function respond(failure: Failure | undefined) {
	if (failure === "throw") throw new TypeError("Failed to fetch");
	if (failure === "status") return { ok: false, statusText: "Service Unavailable" };
	return undefined;
}
const badgeCounts: (number | "clear" | "flag")[] = [];
Object.defineProperty(navigator, "setAppBadge", {
	configurable: true,
	value: async (count?: number) => {
		badgeCounts.push(count ?? "flag");
	},
});
const clearBadge = mock(async () => {
	badgeCounts.push("clear");
});
Object.defineProperty(navigator, "clearAppBadge", {
	configurable: true,
	value: clearBadge,
});

mock.module("./api", () => ({
	client: {
		authenticated,
		routes: {
			fave: {
				all: {
					$get: async () => respond(failAll) ?? { ok: true, json: async () => ({ favorites }) },
				},
				":room": {
					remove: {
						$post: async ({ param }: { param: { room: string } }) => {
							const failed = respond(failRemove);
							if (failed) return failed;
							favorites = favorites.filter((favorite) => favorite.room !== param.room);
							return { ok: true };
						},
					},
				},
			},
		},
	},
}));
mock.module("./components/create", () => ({ default: () => null }));
mock.module("./components/login", () => ({ default: () => null }));
mock.module("./components/profile", () => ({ default: () => null }));
mock.module("./layout/web", () => ({ default: (props: { children: JSX.Element }) => props.children }));
mock.module("./room/local", () => ({
	Local: class {
		close() {}
	},
}));
mock.module("../../moq/js/watch/src/audio/render-worklet.ts?worklet", () => ({
	default: async () => "blob:fake-render",
}));
mock.module("../../moq/js/publish/src/audio/capture-worklet.ts?worklet", () => ({
	default: async () => "blob:fake-capture",
}));
mock.module("../../moq/js/publish/src/video/capture-worker.ts?worklet", () => ({
	default: async () => "blob:fake-worker",
}));

// Keep a real Connection (and its complete type), but supply the in-memory origin.
const originalConnection = Moq.Connection;
mock.module("@moq/net", () => ({
	...Moq,
	Connection: class extends originalConnection {
		override readonly origin = new Signal<Moq.Origin.Table | undefined>(origin);

		constructor() {
			super({ enabled: false });
		}
	},
}));
const { Home } = await import("./home");

// MoQ notifications and Solid resource/effect work settle through microtasks.
async function flush() {
	for (let i = 0; i < 50; i++) await Promise.resolve();
}

const routes: Moq.Origin.Route[] = [];
const catalogs: Json.Snapshot.Producer<object>[] = [];
function announce(path: string): Moq.Origin.Route {
	const route = origin.route(Moq.Path.from(path), { hidden: true });
	const track = route.broadcast.createTrack("catalog.json", { timescale: Moq.Time.Timescale.MILLI });
	if (!track) throw new Error("catalog.json already exists");
	const catalog = new Json.Snapshot.Producer<object>({ track });
	catalog.update({}, Moq.Time.Timestamp.now());
	catalogs.push(catalog);
	routes.push(route);
	route.announce();
	return route;
}
let dispose: (() => void) | undefined;
afterEach(async () => {
	failAll = undefined;
	failRemove = undefined;
	dispose?.();
	dispose = undefined;
	for (const catalog of catalogs) catalog.finish();
	for (const route of routes) route.close();
	origin.close();
	await flush();
	document.body.replaceChildren();
});

test("favorites scope sibling rooms and balance the badge through joins, leaves, removal, and disposal", async () => {
	const element = document.createElement("div");
	document.body.append(element);
	dispose = render(Home, element);
	await flush();
	const roomRoute = announce("room/alice/camera.hang");
	await flush();
	const cards = () => [...element.querySelectorAll("a[href^='/@']")].map((link) => link.parentElement?.parentElement);
	const counts = () => cards().map((card) => card?.querySelector("span.text-gray-400")?.textContent ?? "0");
	expect(counts()).toEqual(["1", "0"]);
	expect(badgeCounts.at(-1)).toBe(1);

	announce("roommate/bob/camera.hang");
	await flush();
	expect(counts()).toEqual(["1", "1"]);
	expect(badgeCounts.at(-1)).toBe(2);

	badgeCounts.length = 0;
	const secondRoomRoute = announce("room/carol/camera.hang");
	await flush();
	expect(counts()).toEqual(["2", "1"]);
	expect(badgeCounts).toEqual([3]);

	roomRoute.close();
	await flush();
	expect(counts()).toEqual(["1", "1"]);
	expect(badgeCounts.at(-1)).toBe(2);
	secondRoomRoute.close();
	await flush();
	expect(counts()).toEqual(["0", "1"]);
	expect(badgeCounts.at(-1)).toBe(1);

	const remove = cards()[1]?.querySelector("button");
	if (!remove) throw new Error("Missing favorite remove button");
	remove.click();
	await flush();
	expect(cards()).toHaveLength(1);
	expect(badgeCounts.at(-1)).toBe("clear");
	expect(clearBadge).toHaveBeenCalled();

	announce("room/dave/camera.hang");
	await flush();
	expect(badgeCounts.at(-1)).toBe(1);
	dispose();
	dispose = undefined;
	await flush();
	expect(badgeCounts.at(-1)).toBe("clear");
});

function mount() {
	const element = document.createElement("div");
	document.body.append(element);
	dispose = render(Home, element);
	return element;
}
const cardsOf = (element: HTMLElement) =>
	[...element.querySelectorAll("a[href^='/@']")].map((link) => link.textContent);
function button(element: HTMLElement, text: string): HTMLButtonElement {
	const found = [...element.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
	if (!found) throw new Error(`Missing ${text} button`);
	return found;
}

for (const failure of ["throw", "status"] as const) {
	test(`a failed favorites load (${failure}) shows Retry instead of a skeleton, and Retry recovers`, async () => {
		favorites = [{ room: "room", created_at: 0 }];
		failAll = failure;
		const element = mount();
		await flush();
		expect(element.querySelector(".animate-pulse")).toBeNull();
		expect(element.textContent).toContain("Couldn't load your favorites");
		expect(cardsOf(element)).toEqual([]);

		failAll = undefined;
		button(element, "Retry").click();
		await flush();
		expect(element.textContent).not.toContain("Couldn't load your favorites");
		expect(cardsOf(element)).toEqual(["room"]);
	});

	test(`a failed favorite removal (${failure}) re-enables the card with an error, and a retry removes it`, async () => {
		favorites = [
			{ room: "room", created_at: 0 },
			{ room: "roommate", created_at: 0 },
		];
		const element = mount();
		await flush();
		const card = () => element.querySelector("a[href='/@roommate']")?.parentElement?.parentElement;
		const remove = () => {
			const found = card()?.querySelector<HTMLButtonElement>("button[title='Remove from favorites']");
			if (!found) throw new Error("Missing remove button");
			return found;
		};

		failRemove = failure;
		remove().click();
		await flush();
		expect(cardsOf(element)).toEqual(["room", "roommate"]);
		expect(card()?.classList.contains("pointer-events-none")).toBe(false);
		expect(card()?.textContent).toContain("Couldn't remove this favorite");

		failRemove = undefined;
		remove().click();
		await flush();
		expect(cardsOf(element)).toEqual(["room"]);
		expect(element.textContent).not.toContain("Couldn't remove this favorite");
	});
}

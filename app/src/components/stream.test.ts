import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import { Signal } from "@moq/signals";
import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import * as Api from "../api";
import type { External } from "../protocol";
import type { Room } from "../room";
import { StreamButton } from "./stream";

const LIFETIME = 3600;
const root = document.createElement("div");
document.body.append(root);

let clock: Manual;
let installed: Clock.Installed;
// Each mint in order, settled by the test.
let mints: PromiseWithResolvers<External>[];
const external = spyOn(Api, "external");
const logged = spyOn(console, "error");
const closing: (() => void)[] = [];

beforeEach(() => {
	clock = new Manual();
	installed = clock.install();
	mints = [];
	external.mockReset();
	external.mockImplementation(() => {
		const mint = Promise.withResolvers<External>();
		mints.push(mint);
		return mint.promise;
	});
	logged.mockReset();
	logged.mockImplementation(() => {});
});

afterEach(() => {
	for (const close of closing.splice(0)) close();
	installed.close();
});

const minted = (token: string, lifetime = LIFETIME): External => ({
	relay: "https://relay.example/hang/friends",
	path: "external/abc",
	publish: token,
	subscribe: "watch",
	lifetime,
});

// Mounts a button for `name`; tokens outlive it, so each test uses its own room.
function mount(name: string): () => void {
	const room = { space: { ordered: new Signal([]) } } as unknown as Room;
	const close = render(() => createComponent(StreamButton, { name, room }), root);
	closing.push(close);
	return close;
}

const press = () => root.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')?.click();
const settle = () => clock.advance(Clock.Duration.ZERO);
const alert = () => root.querySelector('[role="alert"]')?.textContent;
const shows = (token: string) => root.textContent?.includes(`jwt=${token}`) ?? false;

test("an earlier call's failure never shows over a later one's tokens", async () => {
	mount("order");
	press();
	press();
	mints[0]?.reject(new Error("Service Unavailable"));
	await settle();
	expect(mints.length).toBe(2);
	expect(alert()).toBeUndefined();

	mints[1]?.resolve(minted("second"));
	await settle();
	expect(shows("second")).toBe(true);
	expect(alert()).toBeUndefined();
});

test("a failed mint shows its error, and pressing again mints afresh", async () => {
	mount("retry");
	press();
	mints[0]?.reject(new Error("Service Unavailable"));
	await settle();
	expect(alert()).toContain("Service Unavailable");

	press();
	mints[1]?.resolve(minted("fresh"));
	await settle();
	expect(shows("fresh")).toBe(true);
	expect(alert()).toBeUndefined();
});

test("a mint in flight is shared with the button that replaces the one that asked", async () => {
	const close = mount("shared");
	press();
	close();
	mount("shared");
	press();
	mints[0]?.resolve(minted("kept"));
	await settle();
	expect(shows("kept")).toBe(true);
	expect(mints.length).toBe(1);
});

test("open tokens are replaced as they expire, at once after a sleep past it", async () => {
	mount("expiry");
	press();
	mints[0]?.resolve(minted("first"));
	await clock.advance(Clock.Duration.secs(LIFETIME - 1));
	expect(shows("first")).toBe(true);
	await clock.advance(Clock.Duration.secs(1));
	expect(shows("first")).toBe(false);
	mints[1]?.resolve(minted("second"));
	await settle();
	expect(shows("second")).toBe(true);

	clock.suspend(Clock.Duration.secs(LIFETIME));
	window.dispatchEvent(new Event("online"));
	await settle();
	expect(shows("second")).toBe(false);
	expect(mints.length).toBe(3);
});

test("tokens that arrive expired fail instead of minting in a loop", async () => {
	mount("late");
	press();
	clock.suspend(Clock.Duration.secs(LIFETIME));
	mints[0]?.resolve(minted("late"));
	await settle();
	expect(alert()).toContain("expired before they arrived");
	expect(mints.length).toBe(1);
});

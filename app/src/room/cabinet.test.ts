import { afterEach, beforeEach, expect, test } from "bun:test";
import { Signal } from "@moq/signals";
import type { Broadcast } from "./broadcast";
import { Cabinet, direction } from "./cabinet";
import type { Button, Game, Input } from "./game";
import { Vector } from "./geometry";

const HOME = { x: 0.2, y: 0.1, s: 1 };

let input: Signal<Input | undefined>;
let position: Signal<typeof HOME>;
let z: Signal<number>;
let viewport: Signal<Vector>;
let held: Set<Button>;
let closed: number;
let chat: HTMLInputElement;
let cabinet: Cabinet;

// Signals settle on microtasks, all of which run before the next task.
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

beforeEach(async () => {
	input = new Signal<Input | undefined>(undefined);
	position = new Signal(HOME);
	z = new Signal(1);
	viewport = new Signal(Vector.create(400, 800));
	held = new Set();
	closed = 0;
	chat = document.createElement("input");
	document.body.append(chat);

	const source = {
		input,
		sound: new Signal(false),
		press: (button: Button) => held.add(button),
		release: (button: Button) => held.delete(button),
	};
	const tile = {
		source,
		position,
		z,
		scale: new Signal(0.5),
		canvas: { viewport },
		video: { targetSize: new Signal(Vector.create(480, 432)) },
		overlay: () => () => {},
	};
	cabinet = new Cabinet(tile as unknown as Broadcast<Game>, () => closed++);
	await settle();
});
afterEach(() => {
	cabinet.close();
	chat.remove();
});

const root = () => document.querySelector<HTMLElement>('[aria-label^="MoQ Boy"]') as HTMLElement;
const button = (name: string) =>
	[...root().querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name);

// Type `key` wherever the focus is, returning whether the page beyond the game saw it.
function key(type: "keydown" | "keyup", key: string): boolean {
	let seen = false;
	const watch = () => {
		seen = true;
	};
	window.addEventListener(type, watch);
	(document.activeElement ?? document.body).dispatchEvent(
		new KeyboardEvent(type, { key, bubbles: true, cancelable: true }),
	);
	window.removeEventListener(type, watch);
	return seen;
}

test("keys reach the game only while it is being played", async () => {
	expect(key("keydown", "ArrowUp")).toBe(true);
	expect([...held]).toEqual([]);

	button("Play")?.click();
	await settle();
	expect(input.peek()).toBe("keys");
	expect(document.activeElement).toBe(root());

	expect(key("keydown", "ArrowUp")).toBe(false);
	expect(key("keydown", "X")).toBe(false);
	expect([...held]).toEqual(["up", "a"]);
	key("keyup", "x");
	expect([...held]).toEqual(["up"]);

	// The chat takes focus on any letter it sees, so a stray one must not reach it.
	expect(key("keydown", "h")).toBe(false);
});

test("moving to the chat stops the game", async () => {
	input.set("keys");
	await settle();
	chat.focus();
	expect(input.peek()).toBeUndefined();
	expect(key("keydown", "x")).toBe(true);
	expect([...held]).toEqual([]);
});

test("Escape and Done both stop the game, and only then can it be closed", async () => {
	input.set("keys");
	await settle();
	key("keydown", "Escape");
	await settle();
	expect(input.peek()).toBeUndefined();

	input.set("keys");
	await settle();
	expect(button("Close the game")).toBeUndefined();
	button("Done")?.click();
	await settle();
	expect(input.peek()).toBeUndefined();

	button("Close the game")?.click();
	expect(closed).toBe(1);
});

test("playing by touch enlarges the tile, then puts it back unless it was moved", async () => {
	input.set("touch");
	await settle();
	expect(position.peek().s).toBeGreaterThan(1);
	expect(position.peek().x).toBe(0);
	input.set(undefined);
	await settle();
	expect(position.peek()).toEqual(HOME);

	input.set("touch");
	await settle();
	// A tap moves and raises the tile too, so it still shrinks.
	position.update((prev) => ({ ...prev, x: -0.3, y: 0.3 }));
	z.set(2);
	input.set(undefined);
	await settle();
	expect(position.peek()).toEqual({ x: -0.3, y: 0.3, s: HOME.s });
	expect(z.peek()).toBe(2);

	input.set("touch");
	await settle();
	position.update((prev) => ({ ...prev, s: 3 }));
	input.set(undefined);
	await settle();
	expect(position.peek().s).toBe(3);
});

test("turning a phone while playing keeps the picture as large as the touch buttons allow", async () => {
	// The tile is 480 by 432 at half scale.
	const height = () => 432 * 0.5 * position.peek().s;
	input.set("touch");
	await settle();
	const upright = position.peek();

	viewport.set(Vector.create(750, 390));
	await settle();
	const middle = (position.peek().y + 0.5) * 390;
	expect(height()).toBeGreaterThan(390 / 2);
	expect(middle - height() / 2).toBeGreaterThanOrEqual(0);
	expect(middle + height() / 2).toBeLessThanOrEqual(390 - 80);

	viewport.set(Vector.create(400, 800));
	await settle();
	expect(position.peek()).toEqual(upright);

	input.set(undefined);
	await settle();
	expect(position.peek()).toEqual(HOME);
});

test("the picture stays clear of the touch buttons above a phone's wrapped toolbar", async () => {
	input.set("touch");
	await settle();
	const bottom = (position.peek().y + 0.5) * 800 + (432 * 0.5 * position.peek().s) / 2;
	// The buttons sit 160px up, and the pad is 144px tall.
	expect(bottom).toBeLessThanOrEqual(800 - 160 - 144);
});

test("a thumb on the pad means the nearest direction, and none at rest", () => {
	expect(direction(3, -4)).toBeUndefined();
	expect(direction(40, 10)).toBe("right");
	expect(direction(-40, 10)).toBe("left");
	expect(direction(5, -40)).toBe("up");
	expect(direction(5, 40)).toBe("down");
});

test("a context menu restores the corner controls after a drag", () => {
	const row = button("Unmute the game")?.parentElement;
	if (!row) throw new Error("missing corner controls");

	window.dispatchEvent(new MouseEvent("mousedown"));
	expect(row.style.pointerEvents).toBe("none");
	window.dispatchEvent(new MouseEvent("contextmenu"));
	expect(row.style.pointerEvents).toBe("");
});

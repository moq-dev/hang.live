import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import * as Catalog from "@moq/hang/catalog";
import * as Json from "@moq/json";
import * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import Settings from "../settings";
import { Canvas } from "./canvas";
import type { Input } from "./game";
import { Bounds, Vector } from "./geometry";
import { Local } from "./local";
import { chatFields, LIVE_EXPIRY, locationFields } from "./metadata";

// The tile should attach only its volume meter to the player's output.
class Node {
	context = { currentTime: 0, destination: {} };
	outputs = new Set<Node>();
	connect(node: Node) {
		this.outputs.add(node);
	}
	disconnect(node?: Node) {
		if (node) this.outputs.delete(node);
		else this.outputs.clear();
	}
}

class Analyser extends Node {
	getByteTimeDomainData(samples: Uint8Array) {
		samples.fill(128);
	}
}

Object.assign(globalThis, { AnalyserNode: Analyser });
Object.assign(navigator, { mediaDevices: Object.assign(new EventTarget(), { enumerateDevices: async () => [] }) });
// Tile avatars resolve relative to the room's page.
location.href = "https://hang.test/@room";

// Only the demo's connection is external. Give the real offer and cabinet a live game from the start.
mock.module("./game", () => ({
	Game: class {
		role = "game";
		location = locationFields();
		chat = chatFields();
		user = { name: new Signal(undefined) };
		video = { frame: new Signal({}), display: new Signal({ width: 480, height: 432 }) };
		audio = { root: new Signal(new Node()), pan: new Signal(0) };
		live = new Signal(true);
		input = new Signal<Input | undefined>(undefined);
		sound = new Signal(false);
		close() {}
	},
}));
const { Room } = await import("./index");

let clock: Manual;
let installed: Clock.Installed;
let origin: Moq.Origin.Producer;
let room: InstanceType<typeof Room>;
let canvas: Canvas;
const settle = () => clock.advance(Clock.Duration.ZERO);
const fade = Clock.Duration.secs(1);

beforeEach(async () => {
	clock = new Manual();
	installed = clock.install();
	origin = new Moq.Origin.Producer();
	const connection = Object.assign(new Moq.Connection(), { origin: new Signal(origin) });
	const element = document.createElement("canvas");
	element.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 1000);
	canvas = new Canvas(element);
	canvas.viewport.set(Vector.create(1000, 1000));
	const local = new Local({ connection, identity: Moq.Path.from("me") });
	room = new Room({ connection, local, canvas, demo: "https://demo.invalid" });
	await settle();
});

afterEach(() => {
	room.close();
	room.local.close();
	room.connection.close();
	canvas.close();
	origin.close();
	installed.close();
});

function announce(path: string) {
	const publisher = origin.route(Moq.Path.from(path)).broadcast;
	const track = publisher.createTrack(Catalog.TRACK, { timescale: Moq.Time.Timescale.MILLI });
	if (!track) throw new Error("the catalog track was refused");
	return { publisher, track };
}

async function peer(path = "alice/camera") {
	const { publisher, track } = announce(path);
	await settle();
	const tile = room.space.lookup.get(path);
	if (tile?.source.role !== "watch") throw new Error("missing remote tile");
	tile.bounds.set(new Bounds(Vector.create(0, 0), Vector.create(200, 200)));
	tile.source.location.window.handle.set("alice");
	await settle();
	return { tile, source: tile.source, publisher, track };
}

function mouse(type: string, x = 100) {
	canvas.element.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: 100 }));
}

// happy-dom's WheelEvent omits the mouse coordinates.
function wheel(deltaY: number) {
	canvas.element.dispatchEvent(Object.assign(new WheelEvent("wheel", { deltaY }), { clientX: 100, clientY: 100 }));
}

// Fingers down at each of `xs`, or lifting both when there are none.
function touch(type: string, xs: number[]) {
	const targetTouches = xs.map((clientX, identifier) => ({ identifier, clientX, clientY: 100 }));
	const changedTouches = xs.length ? targetTouches : [{ identifier: 0 }, { identifier: 1 }];
	canvas.element.dispatchEvent(Object.assign(new Event(type), { targetTouches, changedTouches }));
}

test("a participant keeps one camera name across alias changes, screen shares and other arrivals", async () => {
	const identity = "guest/0123456789abcdef";
	const screen = await peer(`${identity}/screen`);
	(screen.source.member.user.name as Signal<string | undefined>).set("Ada's Screen (screen)");
	await settle();
	expect(Object.fromEntries(room.names.peek())).toEqual({ [identity]: "guest/01234567" });

	const camera = await peer(`${identity}/camera`);
	const name = camera.source.member.user.name as Signal<string | undefined>;
	name.set("Ada");
	const { publisher: alias } = announce(`${identity}/camera.hang`);
	const bob = await peer("bob/camera");
	expect(Object.fromEntries(room.names.peek())).toEqual({ [identity]: "Ada", bob: "bob" });
	expect(room.space.lookup.get(`${identity}/camera`)).toBe(camera.tile);
	expect(room.space.lookup.has(`${identity}/camera.hang`)).toBe(false);

	bob.publisher.close();
	name.set(undefined);
	await settle();
	expect(Object.fromEntries(room.names.peek())).toEqual({ [identity]: "Ada" });
	camera.source.retry();
	await settle();
	(camera.source.member.user.name as Signal<string | undefined>).set("Grace");
	await settle();
	expect(Object.fromEntries(room.names.peek())).toEqual({ [identity]: "Grace" });
	camera.publisher.close();
	await settle();
	expect(room.space.lookup.has(`${identity}/camera.hang`)).toBe(true);
	expect(room.space.lookup.get(`${identity}/screen`)).toBe(screen.tile);
	expect(Object.fromEntries(room.names.peek())).toEqual({ [identity]: "Grace" });
	alias.close();
	screen.publisher.close();
	await settle();
	expect(room.names.peek().size).toBe(0);
	await peer(`${identity}/camera`);
	expect(Object.fromEntries(room.names.peek())).toEqual({ [identity]: "guest/01234567" });
});

test("the member's headless player follows the canvas, tile position and room speakers", async () => {
	const { enabled, volume } = Settings.audio;
	const initial = { enabled: enabled.peek(), volume: volume.peek() };
	try {
		enabled.set(false);
		canvas.visible.set(false);
		const { source, tile } = await peer();
		const { player } = source.member;
		expect(player.emitter.out.enabled.peek()).toBe(false);
		expect(player.in.video.visible.peek()).toBe("never");
		enabled.set(true);
		volume.set(1.5);
		canvas.visible.set(true);
		tile.step();
		await settle();
		expect(player.in.video.visible.peek()).toBe("always");
		expect(player.emitter.out.enabled.peek()).toBe(true);
		expect(player.emitter.in.volume.peek()).toBe(1.5);
		expect(player.emitter.in.pan?.peek()).toBeLessThan(0);
		source.retry();
		await settle();
		const replacement = source.member.player;
		expect(replacement).not.toBe(player);
		expect(replacement.in.video.visible.peek()).toBe("always");
		expect(replacement.emitter.in.pan?.peek()).toBeLessThan(0);
		expect(replacement.emitter.in.volume.peek()).toBe(1.5);
		tile.bounds.set(new Bounds(Vector.create(800, 0), Vector.create(200, 200)));
		tile.step();
		volume.set(0.25);
		await settle();
		expect(replacement.emitter.in.pan?.peek()).toBeGreaterThan(0);
		expect(replacement.emitter.in.volume.peek()).toBe(0.25);
		enabled.set(false);
		await settle();
		expect(replacement.emitter.out.enabled.peek()).toBe(false);
	} finally {
		enabled.set(initial.enabled);
		volume.set(initial.volume);
	}
});

test("camera mute and screen gain are restored independently on rejoin, including under an alias", async () => {
	const camera = await peer();
	const screen = await peer("alice/screen.hang");
	const bob = await peer("bob/camera");
	camera.source.muted.set(true);
	screen.source.volume.set(0.3);
	camera.publisher.close();
	screen.publisher.close();
	await settle();
	expect(room.space.lookup.has("alice/camera")).toBe(false);
	expect(room.space.lookup.has("alice/screen.hang")).toBe(false);
	const again = await peer("alice/camera.hang");
	expect(again.source.member.player.emitter.out.enabled.peek()).toBe(false);
	expect(again.source.muted.peek()).toBe(true);
	expect(bob.source.muted.peek()).toBe(false);
	const shared = await peer("alice/screen.hang");
	expect(shared.source.muted.peek()).toBe(false);
	expect(shared.source.member.volume.peek()).toBeCloseTo(0.3 * Settings.audio.volume.peek());
});

test("the volume button follows the mouse after a release and across the canvas edge", async () => {
	await peer();
	const control = document.querySelector('input[type="range"]')?.parentElement?.parentElement;
	if (!control) throw new Error("missing peer volume control");
	mouse("mousemove");
	mouse("mousedown");
	mouse("mouseup");
	await settle();
	expect(control.style.pointerEvents).toBe("auto");

	control.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" }));
	mouse("mouseleave");
	await settle();
	expect(control.style.pointerEvents).toBe("auto");
	control.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
	await settle();
	expect(control.style.pointerEvents).toBe("none");

	mouse("mousemove");
	await settle();
	expect(control.style.pointerEvents).toBe("auto");
	mouse("mouseleave");
	await settle();
	expect(control.style.pointerEvents).toBe("none");
});

test("a local drag overrides a pending return and mid-drag updates, then follows the next peer drag", async () => {
	const { tile, source } = await peer();
	const live = source.location.live.window;
	live.set({ x: 0.2 });
	await settle();
	expect(tile.position.peek().x).toBe(0.2);
	live.set(undefined);
	await settle();

	mouse("mousedown");
	await settle();
	mouse("mousemove", 750);
	live.set({ x: -0.1 });
	await settle();
	expect(tile.position.peek().x).toBe(0.25);
	mouse("mouseup");
	live.set(undefined);
	await clock.advance(LIVE_EXPIRY);
	expect(tile.position.peek().x).toBe(0.25);

	live.set({ x: 0.3 });
	await settle();
	expect(tile.position.peek().x).toBe(0.3);
	live.set(undefined);
	await clock.advance(LIVE_EXPIRY);
	expect(tile.position.peek().x).toBe(0.25);
});

test("a wheel zooms a peer's tile only for us, without cancelling a pending return", async () => {
	const { tile, source } = await peer();
	const home = tile.position.peek().x;
	source.location.live.window.set({ x: 0.2, s: 2 });
	await settle();
	expect(tile.position.peek()).toMatchObject({ x: 0.2, s: 1 });
	source.location.live.window.set(undefined);
	await settle();
	wheel(-100);
	expect(tile.position.peek().s).toBeCloseTo(1.1);
	await clock.advance(LIVE_EXPIRY);
	expect(tile.position.peek().x).toBe(home);
	expect(tile.position.peek().s).toBeCloseTo(1.1);
});

test("a peer's snapshots move its tile but never resize it for us", async () => {
	const { tile, source } = await peer();
	wheel(-500);
	source.location.window.position.set({ x: 0.1, y: 0.2, s: 3 });
	await settle();
	expect(tile.position.peek()).toMatchObject({ x: 0.1, y: 0.2, s: 1.5 });

	// Nor does the snapshot a peer's drag returns to.
	source.location.live.window.set({ x: -0.3, s: 4 });
	await settle();
	expect(tile.position.peek()).toMatchObject({ x: -0.3, s: 1.5 });
	source.location.live.window.set(undefined);
	await settle();
	await clock.advance(LIVE_EXPIRY);
	expect(tile.position.peek()).toMatchObject({ x: 0.1, y: 0.2, s: 1.5 });
});

test("a wheel over a locked tile zooms it and shows the zoom cursor", async () => {
	const { tile, source } = await peer();
	source.location.window.handle.set(undefined);
	await settle();
	wheel(-100);
	expect(document.body.style.cursor).toBe("zoom-in");
	expect(tile.position.peek().s).toBeCloseTo(1.1);
	wheel(100);
	expect(document.body.style.cursor).toBe("zoom-out");
	expect(tile.position.peek().s).toBeCloseTo(1);
});

test("dragging a peer's tile streams where it is but not our zoom, and pinching it streams nothing", async () => {
	const { tile } = await peer();
	const live = room.local.camera.location.live.peer;
	const frame = () => canvas.scene.peek()?.(0);

	touch("touchstart", [50, 150]);
	touch("touchmove", [0, 200]);
	frame();
	expect(tile.position.peek().s).toBeCloseTo(2);
	expect(live.peek()).toBeUndefined();
	touch("touchend", []);

	mouse("mousedown");
	mouse("mousemove", 750);
	frame();
	expect(live.peek()).toEqual({ handle: "alice", position: { x: 0.25, y: -0.4 } });
	mouse("mouseup");
	frame();
	expect(live.peek()).toBeUndefined();
	expect(room.local.camera.location.peers.positions.peek()?.alice).toEqual({
		x: 0.25,
		y: -0.4,
		id: expect.any(String),
	});
});

test("the simulcast target follows the zoom a tile is headed for, not each step of the animation", async () => {
	const { tile, source, track } = await peer();
	const catalog = new Json.Snapshot.Producer<Catalog.Root>({ track, deltas: false });
	const display = (width: number) => ({
		video: { display: { width: Catalog.u53(width), height: Catalog.u53(100) }, renditions: {} },
	});
	catalog.update(display(100), Moq.Time.Timestamp.fromMillis(0));
	await settle();
	const targets: (number | undefined)[] = [];
	const dispose = source.video.target.subscribe((target) => targets.push(target?.pixels));
	const before = source.video.target.peek()?.pixels ?? 0;
	expect(before).toBeGreaterThan(0);

	wheel(-1000);
	await settle();
	expect(targets).toHaveLength(1);
	expect(targets[0]).toBeCloseTo(before * 4);

	for (let i = 0; i < 100; i++) {
		tile.step();
		await settle();
	}
	expect(tile.zoom.peek()).toBeCloseTo(2, 1);
	mouse("mousedown");
	mouse("mousemove", 750);
	mouse("mouseup");
	await settle();
	expect(targets).toHaveLength(1);
	dispose();

	// The replacement player follows the same zoom and supplies the HUD's catalog.
	source.retry();
	await settle();
	catalog.update(display(200), Moq.Time.Timestamp.fromMillis(1));
	await settle();
	expect(source.catalog.peek()?.video?.display?.width).toBe(Catalog.u53(200));
	expect(source.video.target.peek()?.pixels).toBeCloseTo(before * 8);
	expect(source.member.player.in.video.target.peek()?.pixels).toBeCloseTo(before * 8);
	catalog.finish();
});

test("moving or zooming a tile never re-sorts the room, but raising one does", async () => {
	const { tile: a, source } = await peer("alice/camera");
	const { tile: b } = await peer("bob/camera");
	// Side by side, with bob, the newest, on top.
	b.bounds.set(new Bounds(Vector.create(400, 0), Vector.create(200, 200)));
	await settle();
	expect(room.space.ordered.peek().slice(-2)).toEqual([a, b]);

	const sorted = mock();
	const dispose = room.space.ordered.subscribe(sorted);
	const wheel = (x: number) =>
		canvas.element.dispatchEvent(
			Object.assign(new WheelEvent("wheel", { deltaY: -100 }), { clientX: x, clientY: 100 }),
		);

	// Bob is already on top, so a drag, a zoom, and another peer's drag of alice all leave the order alone.
	mouse("mousedown", 500);
	await settle();
	for (const x of [600, 700, 750]) {
		mouse("mousemove", x);
		await settle();
	}
	expect(b.position.peek().x).toBe(0.25);
	mouse("mouseup", 750);
	wheel(500);
	await settle();
	expect(b.position.peek().s).toBeCloseTo(1.1);
	source.location.live.window.set({ x: -0.1 });
	await settle();
	expect(a.position.peek().x).toBe(-0.1);
	expect(sorted).not.toHaveBeenCalled();

	// Grabbing alice raises it above bob, once, however far the drag goes.
	mouse("mousedown", 100);
	await settle();
	expect(sorted).toHaveBeenCalledTimes(1);
	expect(room.space.ordered.peek().slice(-2)).toEqual([b, a]);
	mouse("mousemove", 300);
	await settle();
	expect(sorted).toHaveBeenCalledTimes(1);
	mouse("mouseup", 300);
	dispose();
});

test("retry preserves pending moves and never reapplies a move the owner overrode", async () => {
	const { source, publisher, track } = await peer();
	const target = room.local.camera.location.window;
	target.handle.set("camera");
	target.movable.set(true);
	const location = publisher.createTrack("hang/location.json", { timescale: Moq.Time.Timescale.MILLI });
	if (!location) throw new Error("the location track was refused");
	const positions = new Json.Snapshot.Producer({ track: location, deltas: false });
	const catalog = new Json.Snapshot.Producer({ track, deltas: false });
	const start = Moq.Time.Timestamp.fromMillis(0);
	positions.update(
		{ window: { handle: "alice", applied: [] }, peers: { positions: { camera: { x: 0.25, id: "first" } } } },
		start,
	);
	catalog.update({ hang: { location: { track: location.name } } }, start);
	await settle();
	expect(target.applied.peek()).toEqual(["first"]);
	expect(target.position.peek()?.x).toBe(0.25);

	target.position.set({ x: 0.1 });
	const pending = room.local.camera.location.peers.positions;
	pending.set({ alice: { x: 0.4, id: "second" } });
	source.retry();
	await settle();
	expect(target.position.peek()?.x).toBe(0.1);
	expect(target.applied.peek()).toEqual(["first"]);
	expect(pending.peek()?.alice?.id).toBe("second");

	// A real withdrawal still clears both.
	positions.update({}, Moq.Time.Timestamp.fromMillis(1));
	await settle();
	expect(target.applied.peek()).toEqual([]);
	expect(pending.peek()).toBeUndefined();
	positions.finish();
	catalog.finish();
});

test("a departing tile ignores both a pending return and new peer positions", async () => {
	const { source, publisher, tile } = await peer();
	source.location.live.window.set({ x: 0.25, y: 0 });
	await settle();
	source.location.live.window.set(undefined);
	await clock.advance(LIVE_EXPIRY.div(2));
	publisher.close();
	await settle();
	expect(tile.position.peek()).toMatchObject({ x: 2, y: 0 });
	await clock.advance(LIVE_EXPIRY.div(2));
	expect(tile.position.peek()).toMatchObject({ x: 2, y: 0 });
	source.location.live.window.set({ x: 0.1 });
	await settle();
	expect(tile.position.peek()).toMatchObject({ x: 2, y: 0 });
});

test("an alias change detaches the old inbox immediately and keeps the watch open until the fade ends", async () => {
	const { tile, source, publisher } = await peer();
	const close = spyOn(source, "close");
	const target = room.local.camera.location.window;
	target.handle.set("camera");
	target.movable.set(true);
	source.location.peers.positions.set({ camera: { x: 0.25, id: "first" } });
	await settle();
	expect(target.applied.peek()).toEqual(["first"]);
	expect(target.position.peek()?.x).toBe(0.25);

	announce("alice/camera.hang");
	await settle();
	publisher.close();
	await settle();
	expect(tile.visible.peek()).toBe(false);
	expect(room.space.lookup.has("alice/camera.hang")).toBe(true);
	expect(target.applied.peek()).toEqual([]);
	source.location.peers.positions.set({ camera: { x: -0.25, id: "late" } });
	await clock.advance(fade.div(2));
	expect(target.position.peek()?.x).toBe(0.25);
	expect(target.applied.peek()).toEqual([]);
	expect(close).not.toHaveBeenCalled();
	await clock.advance(fade.div(2));
	expect(close).toHaveBeenCalledTimes(1);
});

async function play() {
	const offer = [...document.querySelectorAll("button")].find((button) => button.textContent.includes("Play a game"));
	expect(offer).toBeDefined();
	offer?.click();
	await settle();
	const tile = room.space.lookup.get("game");
	if (tile?.source.role !== "game") throw new Error("missing game tile");
	return { tile, game: tile.source, close: spyOn(tile.source, "close") };
}

test("a visible game or peer keeps the room awake until it hides, goes idle or closes", async () => {
	const release = mock(async () => {});
	const request = mock(async () => ({ release }));
	Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });
	try {
		canvas.visible.set(true);
		await settle();
		expect(request).not.toHaveBeenCalled();
		await play();
		expect(request).toHaveBeenCalledWith("screen");
		const { publisher } = await peer();
		expect(request).toHaveBeenCalledTimes(1);
		expect(release).not.toHaveBeenCalled();

		canvas.visible.set(false);
		await settle();
		expect(release).toHaveBeenCalledTimes(1);
		canvas.visible.set(true);
		await settle();
		expect(request).toHaveBeenCalledTimes(2);
		publisher.close();
		await settle();
		expect(release).toHaveBeenCalledTimes(2);

		await peer("bob/camera");
		expect(request).toHaveBeenCalledTimes(3);
		room.close();
		expect(release).toHaveBeenCalledTimes(3);
	} finally {
		Reflect.deleteProperty(navigator, "wakeLock");
	}
});

test("removing a held game drops its hover and tap, freeing the next tile before mouseup", async () => {
	const { tile, game } = await play();
	game.input.set(undefined);
	tile.bounds.set(new Bounds(Vector.create(0, 0), Vector.create(200, 200)));
	await settle();
	const hover = spyOn(tile.name, "setHovering");
	mouse("mousemove");
	mouse("mousedown");
	expect(document.body.style.cursor).toBe("grabbing");
	expect(hover).toHaveBeenCalledWith(true);
	const { tile: next } = await peer();
	expect(document.body.style.cursor).toBe("default");
	expect(hover).toHaveBeenLastCalledWith(false);
	const over = spyOn(next.name, "setHovering");
	mouse("mousemove");
	expect(over).toHaveBeenCalledWith(true);
	mouse("mouseup");
	expect(game.input.peek()).toBeUndefined();
});

test("the game stays open through its tile's fade when another participant joins", async () => {
	const { tile, game, close } = await play();
	const root = game.audio.root.peek() as unknown as Node;
	const other = new Node();
	root.connect(other);
	expect([...root.outputs]).toEqual([expect.any(Analyser), other]);
	game.sound.set(true);
	tile.bounds.set(new Bounds(Vector.create(0, 0), Vector.create(200, 200)));
	tile.step();
	expect(game.audio.pan.peek()).toBeLessThan(0);
	await peer();
	expect(tile.visible.peek()).toBe(false);
	expect(game.sound.peek()).toBe(false);
	expect([...root.outputs]).toEqual([other]);
	expect(close).not.toHaveBeenCalled();
	await clock.advance(fade);
	expect(close).toHaveBeenCalledTimes(1);
});

test("closing the room ends both pending and newly started fades without advancing time", async () => {
	const { close } = await play();
	const { source } = await peer();
	const stop = spyOn(source, "close");
	room.close();
	await settle();
	expect(close).toHaveBeenCalledTimes(1);
	expect(stop).toHaveBeenCalledTimes(1);
});

test("closing a space resolves a removal even when the fade clock never advances", async () => {
	const { source } = await peer();
	const leaving = room.space.remove("alice/camera");
	room.space.close();
	const before = clock.now();
	expect(await clock.drive(leaving)).toBe(source);
	expect(clock.now()).toEqual(before);
});

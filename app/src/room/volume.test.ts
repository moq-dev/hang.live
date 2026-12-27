import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import * as Moq from "@moq/net";
import { Effect, Signal } from "@moq/signals";
import type { Broadcast } from "./broadcast";
import { Remotes } from "./remotes";
import { type PeerAudio, PeerVolumes, setPeerVolume, Volume } from "./volume";
import type { WatchBroadcast } from "./watch";

// Signals settle on microtasks, all of which run before the next task.
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

const peer = (): PeerAudio => ({ muted: new Signal(false), volume: new Signal(1) });

test("the slider's zero mutes, and unmuting restores the last audible level", () => {
	const audio = peer();
	setPeerVolume(audio, 0.4);
	setPeerVolume(audio, 0);
	expect([audio.muted.peek(), audio.volume.peek()]).toEqual([true, 0.4]);
	audio.muted.set(false);
	expect(audio.volume.peek()).toBe(0.4);

	audio.muted.set(true);
	setPeerVolume(audio, 0.7);
	expect([audio.muted.peek(), audio.volume.peek()]).toEqual([false, 0.7]);

	for (const invalid of [Number.NaN, Number.POSITIVE_INFINITY, -0.1, 1.01]) setPeerVolume(audio, invalid);
	expect([audio.muted.peek(), audio.volume.peek()]).toEqual([false, 0.7]);
});

test("a peer's mute and level outlast its tiles, separately for its camera and screen", async () => {
	const origin = new Moq.Origin.Producer();
	const volumes = new PeerVolumes();
	const tiles = new Map<string, PeerAudio>();
	const remotes = new Remotes({
		origin: new Signal<Moq.Origin.Reader | undefined>(origin.consume()),
		identity: Moq.Path.from("me"),
		enabled: true,
		watch: (effect, path) => {
			tiles.set(path, volumes.use(effect, path));
			effect.cleanup(() => tiles.delete(path));
			return new Signal<string | undefined>(undefined);
		},
	});
	const announce = (path: string) => origin.route(Moq.Path.from(path)).broadcast;
	const tile = async (path: string) => {
		await settle();
		const audio = tiles.get(path);
		if (!audio) throw new Error(`no tile for ${path}, only ${[...tiles.keys()].join(", ")}`);
		return audio;
	};
	try {
		let camera = announce("alice/camera");
		let screen = announce("alice/screen.hang");
		announce("bob/camera");
		(await tile("alice/camera")).muted.set(true);
		setPeerVolume(await tile("alice/screen.hang"), 0.3);

		// Left and rejoined, publishing its camera under the other alias.
		camera.close();
		screen.close();
		await settle();
		expect([...tiles.keys()]).toEqual(["bob/camera"]);
		camera = announce("alice/camera.hang");
		expect((await tile("alice/camera.hang")).muted.peek()).toBe(true);
		expect((await tile("bob/camera")).muted.peek()).toBe(false);

		// Shared its screen again.
		screen = announce("alice/screen.hang");
		const shared = await tile("alice/screen.hang");
		expect([shared.muted.peek(), shared.volume.peek()]).toEqual([false, 0.3]);
	} finally {
		remotes.close();
		origin.close();
	}
});

test("only the peers a visitor changed are remembered once they leave", () => {
	const volumes = new PeerVolumes();
	const visit = (path: string, change: (audio: PeerAudio) => void) => {
		const effect = new Effect();
		const audio = volumes.use(effect, Moq.Path.from(path));
		change(audio);
		effect.close();
		return audio;
	};
	const again = (path: string) => visit(path, () => {});

	const untouched = again("alice/camera");
	expect(again("alice/camera")).not.toBe(untouched);
	const quiet = visit("bob/camera", (audio) => audio.volume.set(0.5));
	expect(again("bob/camera")).toBe(quiet);
	// Put back to normal, it is forgotten like any other.
	visit("bob/camera", (audio) => audio.volume.set(1));
	expect(again("bob/camera")).not.toBe(quiet);
});

let audio: PeerAudio;
let visible: Signal<boolean>;
let name: Signal<string | undefined>;
let place: (tile: DOMRect, canvas: DOMRect) => void;
let control: Volume | undefined;

async function mount() {
	const broadcast = {
		path: "guest/1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed/camera.hang",
		visible,
		overlay: (_effect: unknown, _root: HTMLElement, update: typeof place) => {
			place = update;
			return () => {};
		},
	};
	control = new Volume(broadcast as unknown as Broadcast, { ...audio, user: { name } } as unknown as WatchBroadcast);
	await settle();
	return control;
}

beforeEach(() => {
	audio = peer();
	visible = new Signal(true);
	name = new Signal<string | undefined>("Ada");
});
afterEach(() => {
	control?.close();
	control = undefined;
});

const button = () => document.querySelector("button") as HTMLButtonElement;
const slider = () => document.querySelector('input[type="range"]') as HTMLInputElement;
const root = () => button().parentElement as HTMLElement;
// Whether the button shows, and whether it takes the pointer.
const shown = () => [!root().classList.contains("opacity-0"), root().style.pointerEvents === "auto"];
const open = () => !slider().parentElement?.classList.contains("invisible");

async function fire(target: EventTarget, event: Event) {
	target.dispatchEvent(event);
	await settle();
}
const pointer = (type: string, pointerType: string) => new PointerEvent(type, { pointerType, bubbles: true });
const mouse = (type: string, button = 0) => new MouseEvent(type, { button, bubbles: true });

test("the button and slider control the peer they name", async () => {
	await mount();
	expect(button().ariaLabel).toBe("Mute Ada");
	expect(slider().ariaLabel).toBe("Volume of Ada");
	name.set(undefined);
	await settle();
	expect(button().ariaLabel).toBe("Mute guest/1b9d6bcd");

	slider().value = "0.35";
	await fire(slider(), new Event("input", { bubbles: true }));
	expect(audio.volume.peek()).toBe(0.35);
	expect(slider().ariaValueText).toBe("35%");

	button().click();
	await settle();
	expect(audio.muted.peek()).toBe(true);
	expect([button().ariaPressed, slider().value]).toEqual(["true", "0"]);

	button().click();
	await settle();
	expect([button().ariaPressed, slider().value]).toEqual(["false", "0.35"]);
});

test("the button shows while its tile is hovered or turned down, and goes with the tile", async () => {
	const control = await mount();
	expect(shown()).toEqual([false, false]);

	control.setHovering(true);
	await settle();
	expect(shown()).toEqual([true, true]);
	control.setHovering(false);
	await settle();
	expect(shown()).toEqual([false, false]);

	audio.volume.set(0.5);
	await settle();
	expect(shown()).toEqual([true, true]);
	audio.volume.set(1);
	audio.muted.set(true);
	await settle();
	expect(shown()).toEqual([true, true]);
	expect(open()).toBe(false);

	visible.set(false);
	await settle();
	expect(button()).toBeNull();
	expect(slider()).toBeNull();
});

test("the slider opens for a mouse, the keyboard, and a tap", async () => {
	await mount();
	await fire(root(), pointer("pointerenter", "mouse"));
	expect(open()).toBe(true);
	// A drag that wanders off the slider keeps it until the release.
	await fire(slider(), pointer("pointerdown", "mouse"));
	await fire(root(), pointer("pointerleave", "mouse"));
	expect(open()).toBe(true);
	await fire(document.body, pointer("pointerup", "mouse"));
	expect(open()).toBe(false);

	button().focus();
	await settle();
	expect([open(), ...shown()]).toEqual([true, true, true]);
	slider().focus();
	await settle();
	expect(open()).toBe(true);
	slider().blur();
	await settle();
	expect(open()).toBe(false);

	await fire(button(), pointer("pointerdown", "touch"));
	await fire(button(), pointer("pointerup", "touch"));
	expect(open()).toBe(true);
	await fire(document.body, pointer("pointerdown", "touch"));
	expect(open()).toBe(false);
});

test("a touchscreen shows the button even when a mouse is the primary pointer", async () => {
	const media = spyOn(window, "matchMedia").mockImplementation(
		(query) => ({ matches: query === "(any-pointer: coarse)" }) as MediaQueryList,
	);
	try {
		await mount();
		expect([open(), ...shown()]).toEqual([false, true, true]);
	} finally {
		media.mockRestore();
	}
});

test("a tile's drag passes beneath the button, and pressing the button drags nothing", async () => {
	audio.muted.set(true);
	await mount();

	for (const release of [mouse("mouseup"), new Event("blur")]) {
		await fire(document.body, mouse("mousedown"));
		expect(shown()).toEqual([true, false]);
		await fire(window, release);
		expect(shown()).toEqual([true, true]);
	}
	// Another button starts no drag.
	await fire(document.body, mouse("mousedown", 2));
	expect(shown()).toEqual([true, true]);

	const reached: string[] = [];
	const types = ["mousedown", "touchstart", "wheel"];
	const record = (e: Event) => void reached.push(e.type);
	for (const type of types) window.addEventListener(type, record);
	for (const type of types) await fire(slider(), new Event(type, { bubbles: true }));
	for (const type of types) window.removeEventListener(type, record);
	expect(reached).toEqual([]);
	expect(shown()).toEqual([true, true]);
});

test("the control stays in the window and above the toolbars, wherever its tile is", async () => {
	await mount();
	const canvas = new DOMRect(0, 0, 320, 640);
	const at = async (tile: DOMRect) => {
		place(tile, canvas);
		await settle();
		const side = slider().parentElement?.classList.contains("left-full") ? "right" : "left";
		return [Number.parseInt(root().style.left, 10), Number.parseInt(root().style.top, 10), side];
	};
	expect(await at(new DOMRect(100, 100, 200, 150))).toEqual([260, 210, "left"]);
	// Too narrow and close to the edge for the slider to open toward the tile's middle.
	expect(await at(new DOMRect(32, 100, 80, 60))).toEqual([72, 120, "right"]);
	// A tile larger than the window stays clear of the wrapped toolbar until it fits on one row.
	const large = new DOMRect(-50, -50, 800, 800);
	expect(await at(large)).toEqual([280, 448, "left"]);
	// A low tile keeps the button attached so hover can reach it.
	canvas.width = 600;
	expect(await at(new DOMRect(100, 500, 200, 80))).toEqual([260, 500, "left"]);
	canvas.width = 639;
	expect(await at(large)).toEqual([599, 448, "left"]);
	canvas.width = 640;
	expect(await at(large)).toEqual([600, 528, "left"]);
});

import { Effect, Signal } from "@moq/signals";
import * as DOM from "@moq/ui/dom";
import Settings from "../settings";
import type { Broadcast } from "./broadcast";
import type { Button, Game } from "./game";
import { clampScale } from "./metadata";

// The keys that play, the same ones as on https://moq.dev/boy.
const KEYS: Record<string, Button> = {
	arrowup: "up",
	arrowdown: "down",
	arrowleft: "left",
	arrowright: "right",
	z: "b",
	x: "a",
	enter: "start",
	shift: "select",
};

// The tile's width while playing, in CSS pixels, when the window has room for it.
const PLAY_WIDTH = 480;
// Space the touch buttons and chat bar take at the bottom of the window, and the header at its top.
const PAD_HEIGHT = 260;
const HEADER_HEIGHT = 64;
// In a window wider than tall, the touch buttons sit in its corners instead: the space each side takes, the chat bar's
// at the bottom, and the least the room keeps between a tile and the top.
const PAD_WIDTH = 180;
const CHAT_HEIGHT = 80;
const EDGE = 32;
// A window narrower than this, Tailwind's `sm`, wraps the toolbar holding the chat bar onto up to three rows, which take
// this much more at the bottom.
const NARROW = 640;
const WRAPPED_HEIGHT = 80;

// A tile narrower than this, in CSS pixels, has room only for the Play button.
const ROOMY = 210;

const ROUND =
	"cursor-pointer flex items-center justify-center rounded-full bg-black/60 hover:bg-black/90 text-white border border-white/30";
const PAD =
	"pointer-events-auto touch-none select-none [-webkit-touch-callout:none] flex items-center justify-center bg-black/60 text-white border border-white/40 font-bold data-[held]:bg-white/40";

/** How a tile sits in the window: wide enough for text, and with more space above it than below. */
type Fit = Record<"roomy" | "above", Signal<boolean>>;

/**
 * The controls over a game's tile: what it is, how to play, and the buttons to play it by touch.
 *
 * Playing is keyboard focus: keys reach the game only while this element holds it, so typing in chat, clicking
 * anything else, or leaving the window lets go of every button.
 */
export class Cabinet {
	readonly #tile: Broadcast<Game>;
	readonly #game: Game;
	readonly #close: () => void;
	readonly #signals = new Effect();

	constructor(tile: Broadcast<Game>, close: () => void) {
		this.#tile = tile;
		this.#game = tile.source;
		this.#close = close;
		this.#signals.run(this.#render.bind(this));
		this.#signals.run(this.#runPlacement.bind(this));
	}

	#render(effect: Effect) {
		const game = this.#game;
		const root = DOM.create("div", {
			className: "fixed pointer-events-none select-none outline-none rounded-xl",
			tabIndex: -1,
			attributes: { role: "group", "aria-label": "MoQ Boy, a live Game Boy anyone can play" },
		});

		const fit: Fit = { roomy: new Signal(true), above: new Signal(false) };
		this.#tile.overlay(effect, root, (tile, canvas) => {
			root.style.left = `${Math.round(tile.x)}px`;
			root.style.top = `${Math.round(tile.y)}px`;
			root.style.width = `${Math.round(tile.width)}px`;
			root.style.height = `${Math.round(tile.height)}px`;
			fit.roomy.set(tile.width >= ROOMY);
			fit.above.set(tile.top - canvas.top > canvas.bottom - tile.bottom);
		});

		DOM.render(effect, document.body, root);

		// Before the controls change below, since removing a focused button would read as the visitor leaving.
		effect.run((effect) => {
			if (effect.get(game.input)) root.focus({ preventScroll: true });
		});

		effect.run((effect) => {
			const input = effect.get(game.input);
			root.classList.toggle("ring-4", !!input);
			root.classList.toggle("ring-yellow-400", !!input);
			if (input === "touch") this.#pad(effect, root);
			this.#caption(effect, root, fit);
			this.#corner(effect, root);
			if (!input) this.#invite(effect, root);
		});

		effect.event(root, "keydown", (e) => this.#key(e, root));
		effect.event(root, "keyup", (e) => {
			const button = KEYS[e.key.toLowerCase()];
			if (button) game.release(button);
		});
		effect.event(root, "focusout", (event) => {
			const e = event as FocusEvent;
			if (!(e.relatedTarget instanceof Node && root.contains(e.relatedTarget))) game.input.set(undefined);
		});
	}

	#key(e: KeyboardEvent, root: HTMLElement) {
		const game = this.#game;
		if (!game.input.peek() || e.ctrlKey || e.altKey || e.metaKey) return;
		if (e.key === "Escape") {
			e.preventDefault();
			game.input.set(undefined);
			return;
		}
		// Enter and Space on one of our own buttons click it.
		if (e.target !== root && (e.key === "Enter" || e.key === " ")) return;

		const button = KEYS[e.key.toLowerCase()];
		// Swallow a stray letter too, since the chat takes focus on any it sees and would end the game.
		if (!button && e.key.length !== 1) return;
		e.preventDefault();
		e.stopPropagation();
		if (button && !e.repeat) game.press(button);
	}

	// The Play button. A click or tap anywhere on the tile plays too, so the pointer passes through to the canvas,
	// which tells a click from a drag. The button itself serves the keyboard and screen readers.
	#invite(effect: Effect, root: HTMLElement) {
		const play = DOM.create("button", {
			type: "button",
			className:
				"absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-2 rounded-full bg-yellow-400 px-5 py-2.5 text-lg font-bold text-black shadow-xl ring-4 ring-black/30",
		});
		play.append(DOM.create("span", { className: "icon-[mdi--gamepad-variant] text-2xl" }), "Play");
		effect.event(play, "click", () => this.#game.input.set("keys"));
		DOM.render(effect, root, play);
	}

	// What the tile is, along its bottom edge, or the keys that play it, outside the picture so they never cover it.
	#caption(effect: Effect, root: HTMLElement, fit: Fit) {
		const input = this.#game.input.peek();
		// The touch buttons speak for themselves.
		if (input === "touch") return;

		const [title, detail] = input
			? ["Arrows move · X is A · Z is B", "Enter is Start · Shift is Select · Esc stops"]
			: ["MoQ Boy, streamed live", "Anyone online can press its buttons."];
		const caption = DOM.create(
			"div",
			{},
			DOM.create("div", { className: "font-bold text-sm", textContent: title }),
			DOM.create("div", { className: "text-xs text-white/80", textContent: detail }),
		);
		effect.run((effect) => {
			const place = !input
				? "bottom-0 rounded-b-xl bg-gradient-to-t from-black via-black/80 to-transparent px-3 pb-2 pt-8"
				: effect.get(fit.above)
					? "bottom-full mb-4 py-2 bg-black/70 rounded-lg"
					: "top-full mt-4 py-2 bg-black/70 rounded-lg";
			caption.className = `absolute inset-x-0 text-center text-white leading-tight ${place}`;
			// Inspect MoQ reads out over the bottom of the picture.
			caption.hidden = !effect.get(fit.roomy) || (!input && effect.get(Settings.debug.tracks));
		});
		DOM.render(effect, root, caption);
	}

	#corner(effect: Effect, root: HTMLElement) {
		const game = this.#game;
		const row = DOM.create("div", { className: "absolute right-2 top-2 flex gap-2 pointer-events-auto" });
		// Leaving the canvas ends a drag, so let one pass beneath the buttons.
		effect.event(window, "mousedown", (event) => {
			if (!(event.target instanceof Node && row.contains(event.target))) row.style.pointerEvents = "none";
		});
		// Opening a context menu can swallow the mouseup.
		const restore = () => {
			row.style.pointerEvents = "";
		};
		effect.event(window, "mouseup", restore);
		effect.event(window, "contextmenu", restore);

		const sound = DOM.create("button", { type: "button", className: `${ROUND} size-9 text-lg` });
		effect.run((effect) => {
			const on = effect.get(game.sound);
			sound.title = on ? "Mute the game" : "Unmute the game";
			sound.setAttribute("aria-label", sound.title);
			sound.replaceChildren(
				DOM.create("span", { className: on ? "icon-[mdi--volume-high]" : "icon-[mdi--volume-off]" }),
			);
		});
		effect.event(sound, "click", () => game.sound.update((on) => !on));
		// Keep focus on the game, whose Start button is the Enter key.
		effect.event(sound, "mousedown", (e) => e.preventDefault());

		const playing = !!game.input.peek();
		const leave = DOM.create("button", { type: "button", className: `${ROUND} h-9 min-w-9 text-lg` });
		if (playing) {
			leave.append(DOM.create("span", { className: "px-3 text-sm font-bold", textContent: "Done" }));
		} else {
			leave.title = "Close the game";
			leave.setAttribute("aria-label", leave.title);
			leave.append(DOM.create("span", { className: "icon-[mdi--close]" }));
		}
		effect.event(leave, "click", () => (playing ? game.input.set(undefined) : this.#close()));

		row.append(sound, leave);
		DOM.render(effect, root, row);
	}

	// A Game Boy's buttons along the bottom of the screen, or in its corners when wide, clear of the picture, for two thumbs.
	#pad(effect: Effect, root: HTMLElement) {
		const pad = DOM.create("div", {
			className:
				"fixed left-[env(safe-area-inset-left)] right-[env(safe-area-inset-right)] above-chat mx-auto max-w-lg landscape:max-w-none px-5 flex items-end justify-between",
		});

		const cross = DOM.create("div", {
			className: `${PAD} relative size-36 rounded-full text-2xl`,
			attributes: { role: "group", "aria-label": "Direction pad" },
		});
		for (const [name, icon, place] of [
			["up", "icon-[mdi--arrow-up-bold]", "left-1/2 top-2 -translate-x-1/2"],
			["down", "icon-[mdi--arrow-down-bold]", "left-1/2 bottom-2 -translate-x-1/2"],
			["left", "icon-[mdi--arrow-left-bold]", "top-1/2 left-2 -translate-y-1/2"],
			["right", "icon-[mdi--arrow-right-bold]", "top-1/2 right-2 -translate-y-1/2"],
		] as const) {
			cross.append(DOM.create("span", { className: `absolute ${icon} ${place}`, dataset: { name } }));
		}
		// One surface rather than four buttons, so a thumb can slide between directions.
		this.#thumb(effect, cross, (e) => {
			const rect = cross.getBoundingClientRect();
			return direction(e.clientX - rect.left - rect.width / 2, e.clientY - rect.top - rect.height / 2);
		});

		const button = (name: Button, label: string, className: string) => {
			const el = DOM.create("button", {
				type: "button",
				className: `${PAD} ${className}`,
				textContent: label,
				attributes: { "aria-label": label },
			});
			this.#thumb(effect, el, () => name);
			return el;
		};
		const meta = DOM.create("div", { className: "flex flex-col landscape:flex-row gap-3 pb-1" });
		meta.append(
			button("select", "Select", "rounded-full h-9 px-3 text-xs"),
			button("start", "Start", "rounded-full h-9 px-3 text-xs"),
		);
		const face = DOM.create("div", { className: "flex items-end gap-3" });
		face.append(
			button("b", "B", "size-16 rounded-full text-xl"),
			button("a", "A", "size-16 rounded-full text-xl mb-10"),
		);

		// Only a wide window stacks these two; otherwise the pad spreads all three.
		const right = DOM.create("div", { className: "contents landscape:flex flex-col items-end gap-3" }, meta, face);
		pad.append(cross, right);
		DOM.render(effect, root, pad);
	}

	// Hold whichever button `at` names for as long as a finger stays down on `el`.
	#thumb(effect: Effect, el: HTMLElement, at: (e: PointerEvent) => Button | undefined) {
		const game = this.#game;
		let held: { pointer: number; button?: Button } | undefined;
		const hold = (button: Button | undefined) => {
			if (!held || held.button === button) return;
			if (held.button) game.release(held.button);
			if (button) game.press(button);
			held.button = button;
			el.toggleAttribute("data-held", !!button);
		};
		const lift = (e: PointerEvent) => {
			if (held?.pointer !== e.pointerId) return;
			hold(undefined);
			held = undefined;
		};

		effect.event(el, "pointerdown", (e) => {
			if (held) return;
			el.setPointerCapture(e.pointerId);
			held = { pointer: e.pointerId };
			hold(at(e));
		});
		effect.event(el, "pointermove", (e) => {
			if (held?.pointer === e.pointerId) hold(at(e));
		});
		effect.event(el, "pointerup", lift);
		effect.event(el, "pointercancel", lift);
		// Keep focus on the game, which a press would otherwise move to the button or the page.
		effect.event(el, "mousedown", (e) => e.preventDefault());
		effect.event(el, "contextmenu", (e) => e.preventDefault());
	}

	// Enlarge a small tile while playing, clear of the touch buttons however the window turns, then undo what the visitor
	// left alone: a tap on the picture moves it, but must not leave it covering the room.
	#runPlacement(effect: Effect) {
		const input = effect.get(this.#game.input);
		if (!input) return;

		const tile = this.#tile;
		const home = tile.position.peek();
		let playing = home;
		effect.run((effect) => {
			const viewport = effect.get(tile.canvas.viewport);
			const scale = effect.get(tile.scale);
			const size = tile.video.targetSize.peek();

			const wide = input === "touch" && viewport.x > viewport.y;
			const top = wide ? EDGE : HEADER_HEIGHT;
			const wrapped = viewport.x < NARROW ? WRAPPED_HEIGHT : 0;
			const bottom = (wide ? CHAT_HEIGHT : input === "touch" ? PAD_HEIGHT : HEADER_HEIGHT) + wrapped;
			const free = viewport.y - top - bottom;
			const across = wide ? viewport.x - 2 * PAD_WIDTH : viewport.x * 0.92;
			const s = Math.min(PLAY_WIDTH, across, (free * size.x) / size.y) / (size.x * scale);

			playing =
				input === "touch"
					? // Never wider than what the buttons leave.
						{ ...tile.position.peek(), x: 0, y: (top + free / 2) / viewport.y - 0.5, s: clampScale(s) }
					: { ...tile.position.peek(), s: clampScale(Math.max(home.s, s)) };
			tile.position.set(playing);
		});

		effect.cleanup(() => {
			tile.position.update((now) => ({
				...now,
				...(now.x === playing.x && now.y === playing.y ? { x: home.x, y: home.y } : {}),
				s: now.s === playing.s ? home.s : now.s,
			}));
		});
	}

	close() {
		// Nothing may stay held once the controls are gone.
		this.#game.input.set(undefined);
		this.#signals.close();
	}
}

/** The one direction a thumb at `x`, `y` from the pad's center means, or none while it rests on the center. */
export function direction(x: number, y: number): Button | undefined {
	if (Math.hypot(x, y) < 14) return undefined;
	if (Math.abs(x) > Math.abs(y)) return x > 0 ? "right" : "left";
	return y > 0 ? "down" : "up";
}

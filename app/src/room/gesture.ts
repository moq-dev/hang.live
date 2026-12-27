import type { Getter, Signal } from "@moq/signals";
import { type Bounds, Vector } from "./geometry";
import { clampScale, type LocationFields, type Position } from "./metadata";
import * as Peers from "./peers";
import type { Deform } from "./physics";

/** How far a press may wander, in canvas pixels, and still not be a drag. */
export const TAP = 8;

/** A tile gestures can move: our own broadcast or a remote peer's. */
export type Tile = {
	bounds: Signal<Bounds>;
	/** Where the tile is headed, which is where it's drawn unless a peer places it elsewhere. */
	position: Signal<Required<Position>>;
	/** Where the tile stacks among the others, highest on top, which peers never see. */
	z: Signal<number>;
	/** Where to return after a live peer drag, until a local move takes over. */
	heldFrom: Signal<Position | undefined>;
	dragPoint: Signal<Vector>;
	zoomCenter: Signal<Vector>;
	deform: Deform;
	visible: Signal<boolean>;
	source: Local | Remote;
};

/** Our own broadcast, which publishes its placement and carries the moves we ask of peers. */
export type Local = {
	role: "publish";
	location: { window: Pick<LocationFields["window"], "position">; peers: LocationFields["peers"] };
};

/** A remote peer's broadcast, which we move by asking its peer, or a game, which no peer owns. */
export type Remote = {
	role: "watch" | "game";
	location: { window: Pick<LocationFields["window"], "position" | "handle" | "applied"> };
	/** Whether the peer publishes its location; a tile from a tool outside Hang, such as OBS, moves only locally. */
	located: Getter<boolean>;
};

/** One finger on the canvas, in canvas coordinates. */
export type Touch = { id: number; point: Vector };

/** Whether `tile` belongs to a peer refusing moves: one that publishes its location but hides its handle. */
export function locked(tile: Tile): boolean {
	return tile.source.role === "watch" && tile.source.located.peek() && !tile.source.location.window.handle.peek();
}

/** Hands out stacking indexes, so the newest or grabbed tile draws on top. */
export class Stack {
	/** The highest index handed out or seen. */
	top = 0;

	/** Put the tile stacked at `z` above every other. */
	push(z: Signal<number>) {
		z.set(++this.top);
	}

	/** Put the tile stacked at `z` on top unless it already is. */
	raise(z: Signal<number>) {
		if (z.peek() !== this.top) this.push(z);
	}
}

/** What a gesture reads from the room. */
type GestureProps<T extends Tile> = {
	/** Every tile in stacking order, bottom first. */
	ordered: Signal<T[]>;
	/** Every tile in the order it joined. */
	joined: ReadonlyMap<string, T>;
	/** The canvas size, which positions are relative to. */
	viewport: Signal<Vector>;
	stack: Stack;
};

/**
 * The room's mouse and touch gestures: dragging, wheel and pinch zoom, and the moves they ask of peers.
 *
 * Zooming a remote tile is the viewer's own business, so it works on a locked one and never moves it or reaches its peer.
 */
export class Gesture<T extends Tile> {
	#props: GestureProps<T>;

	#dragging?: T;
	// Whether this gesture moved the held tile, so letting go publishes where it landed.
	#moved = false;
	// Where a finger landed on a remote tile, until it wanders far enough to drag rather than start a pinch.
	#landed?: Vector;
	// Where each remote tile sat before the moves we asked of it, restored if its peer locks first.
	#homes = new WeakMap<T, Position>();

	// The fingers down, by identifier.
	#touches = new Set<number>();
	// The finger spread and scale a pinch started from, absent unless the fingers started apart.
	#pinch?: { distance: number; scale: number };

	constructor(props: GestureProps<T>) {
		this.#props = props;
	}

	/** The tile a gesture is holding, if any. */
	get dragging(): T | undefined {
		return this.#dragging;
	}

	/** The held tile once the gesture moved it, which a pinch on a remote tile never does. */
	get moving(): T | undefined {
		return this.#moved ? this.#dragging : undefined;
	}

	/** The topmost tile under `point`. */
	at(point: Vector): T | undefined {
		const tiles = this.#props.ordered.peek();
		for (let i = tiles.length - 1; i >= 0; i--) {
			if (tiles[i].bounds.peek().contains(point)) return tiles[i];
		}
		return undefined;
	}

	/** Press at `point`, grabbing the tile there unless it's locked, and return that tile. */
	down(point: Vector): T | undefined {
		const tile = this.#press(point);
		if (this.#dragging) this.#place(this.#dragging, point);
		return tile;
	}

	// Grab the tile at `point` where it sits, unless it's locked, and return that tile.
	#press(point: Vector): T | undefined {
		this.#end();

		const tile = this.at(point);
		if (!tile || locked(tile)) return tile;

		tile.dragPoint.set(within(tile, point));
		this.#grab(tile);
		this.#props.stack.raise(tile.z);
		return tile;
	}

	/** Drag the held tile to `point`, returning false when nothing is held. */
	move(point: Vector): boolean {
		const tile = this.#dragging;
		if (!tile) return false;
		this.#follow(tile, point);
		return true;
	}

	/** Let go, publishing where the held tile landed, and return it. */
	up(): T | undefined {
		return this.#release();
	}

	/** Zoom the held tile, or else the one under `point`, by a wheel's `delta`, and return it. */
	wheel(point: Vector, delta: number): T | undefined {
		let tile = this.#dragging;
		if (!tile) {
			tile = this.at(point);
			if (!tile) return undefined;
			this.#props.stack.raise(tile.z);
		}

		const local = tile.source.role === "watch";
		tile.zoomCenter.set(within(tile, point));
		if (!local && tile !== this.#dragging) this.#begin(tile);

		const scale = -delta * 0.001;
		tile.deform.zoom += scale * 5;
		tile.position.update((prev) => ({ ...prev, s: clampScale(prev.s + scale) }));

		if (!local) this.#publish(tile);
		return tile;
	}

	/** Start a touch gesture with every finger now down, one dragging and two pinching, and return whether it holds a tile. */
	touchStart(touches: readonly Touch[]): boolean {
		this.#touches = new Set(touches.map((touch) => touch.id));

		if (touches.length === 1) {
			this.#touchDown(touches[0].point);
		} else if (touches.length === 2) {
			this.#pinchStart(touches[0], touches[1]);
		}

		return this.#dragging !== undefined;
	}

	// Grab the tile under a first finger. A second one often follows to pinch, so a remote tile stays put until it drags.
	#touchDown(point: Vector) {
		this.#press(point);
		const tile = this.#dragging;
		if (tile?.source.role === "watch") this.#landed = point;
		else if (tile) this.#place(tile, point);
	}

	// Pinch the tile between `a` and `b`, if there is one.
	#pinchStart(a: Touch, b: Touch) {
		const tile = this.at(middle(a.point, b.point));
		if (!tile) return;

		// Re-grab only on a new target, so a drag that turns into a pinch keeps the tile's pre-gesture placement.
		if (this.#dragging !== tile) {
			this.#release();
			this.#grab(tile);
		}

		const distance = a.point.sub(b.point).length();
		this.#pinch = distance > 0 ? { distance, scale: tile.position.peek().s } : undefined;
		this.#props.stack.raise(tile.z);
	}

	/** Follow the fingers still down, returning false when no tile is held. */
	touchMove(touches: readonly Touch[]): boolean {
		// A mouse drag may hold a tile while a stray touch moves.
		const tile = this.#touches.size > 0 ? this.#dragging : undefined;
		if (!tile) return false;

		if (touches.length === 1) {
			const { point } = touches[0];
			if (this.#landed && point.sub(this.#landed).length() <= TAP) return true;
			this.#landed = undefined;
			this.#follow(tile, point);
		} else if (touches.length === 2) {
			const [a, b] = touches;
			const center = middle(a.point, b.point);
			tile.zoomCenter.set(within(tile, center));

			if (this.#pinch) {
				const scale = (this.#pinch.scale * a.point.sub(b.point).length()) / this.#pinch.distance;
				tile.deform.zoom += (scale - tile.position.peek().s) * 5;
				tile.position.update((prev) => ({ ...prev, s: clampScale(scale) }));
			}

			if (tile.source.role !== "watch") this.#place(tile, center);
		}

		return true;
	}

	/** Lift the fingers `ended` with `remaining` still down, returning the tile if that let it go. */
	touchEnd(ended: readonly number[], remaining: readonly Touch[]): T | undefined {
		if (!this.#touches.size) return undefined;
		for (const id of ended) this.#touches.delete(id);

		const tile = this.#dragging;
		if (!tile) return undefined;

		// Fingers rarely lift together, and the last one off a remote tile's pinch must not drag it for everyone.
		if (this.#touches.size === 0 || (this.#touches.size === 1 && tile.source.role === "watch"))
			return this.#release();

		// A pinch down to one finger drags, switching to the tile under that finger if it's another one.
		if (this.#touches.size === 1 && remaining.length === 1) {
			this.#pinch = undefined;

			const under = this.at(remaining[0].point);
			if (under && under !== tile && !locked(under)) {
				this.#release();
				this.#grab(under);
				this.#landed = remaining[0].point;
			}
		}

		return undefined;
	}

	/** Abandon the touch gesture, publishing where the held tile landed, and return it. */
	touchCancel(): T | undefined {
		this.#touches.clear();
		return this.#release();
	}

	/** Drop a departing tile without publishing its transient position. */
	drop(tile: T): boolean {
		if (this.#dragging !== tile) return false;
		this.#touches.clear();
		this.#end();
		return true;
	}

	/**
	 * Stop moving a remote tile whose peer stopped accepting moves at `handle`, by locking or leaving, and put it
	 * back if that rejected our move. Returns whether it ended the gesture holding the tile.
	 */
	revoke(tile: T, handle: string): boolean {
		const carrier = this.#carrier();
		const pending = carrier ? Peers.drop(carrier, handle) : false;

		// A lock mid-gesture ends it, pinch included, so a later touch can't resume its baseline.
		const moved = this.moving === tile;
		const dragging = this.drop(tile);

		// A rejected move puts the tile back where it sat before our moves, overlaid with whatever placement the
		// peer published. A departing tile is already fading away.
		if (!moved && !pending) return dragging;
		if (!tile.visible.peek() || tile.source.role !== "watch") return dragging;
		const placed = { ...this.#homes.get(tile), ...tile.source.location.window.position.peek() };
		// The zoom stays local, so neither the remembered spot nor the peer replaces it.
		tile.position.update((prev) => ({ ...prev, ...placed, s: prev.s }));
		return dragging;
	}

	/** Stop asking `peer` to move once it confirms the move we asked for. */
	settle(peer: Peers.Peer) {
		const carrier = this.#carrier();
		if (carrier) Peers.settle(carrier, peer);
	}

	// Let go of the held tile, if any, publishing where it landed if it moved, and return it.
	#release(): T | undefined {
		const tile = this.#dragging;
		if (tile && this.#moved) this.#publish(tile);
		this.#end();
		return tile;
	}

	#end() {
		this.#dragging = undefined;
		this.#moved = false;
		this.#landed = undefined;
		this.#pinch = undefined;
	}

	// Hold `tile`, and nothing else.
	#grab(tile: T) {
		this.#end();
		this.#dragging = tile;
	}

	// Take over `tile`'s placement, superseding a peer's drag and any pending return to its starting point, and
	// remember where it was.
	#begin(tile: T) {
		tile.heldFrom.set(undefined);

		// A rejected move should still return to the spot from before any move we have pending.
		if (tile.source.role !== "watch") return;
		const handle = tile.source.location.window.handle.peek();
		if (handle && this.#carrier()?.peek()?.[handle]) return;
		this.#homes.set(tile, { ...tile.position.peek() });
	}

	// Drag `tile` to `point`, wobbling it toward the move, without publishing yet.
	#follow(tile: T, point: Vector) {
		const delta = point.sub(tile.bounds.peek().middle());
		tile.deform.velocity = tile.deform.velocity.add(delta.mult(0.12));
		this.#place(tile, point);
	}

	// Center the held `tile` on `point` without publishing it.
	#place(tile: T, point: Vector) {
		if (!this.#moved) this.#begin(tile);
		this.#moved = true;

		const viewport = this.#props.viewport.peek();
		tile.position.update((prev) => ({ ...prev, x: point.x / viewport.x - 0.5, y: point.y / viewport.y - 0.5 }));
	}

	// Publish where `tile` sits: our own directly, and a remote one by asking its peer.
	#publish(tile: T) {
		const position = tile.position.peek();
		const source = tile.source;

		if (source.role === "publish") {
			source.location.window.position.update((old) => ({ ...old, ...position }));
			return;
		}

		const window = source.location.window;
		const handle = window.handle.peek();
		if (!handle) return;

		// Remote Control only decides who may move us, so we ask even with it off.
		const moves = this.#carrier();
		if (!moves) return;

		// Without our zoom, which would resize the tile for everyone.
		const { x, y } = position;
		Peers.request(moves, { handle, position: window.position.peek(), applied: window.applied.peek() }, { x, y });
	}

	// The peer moves we ask, all through the earliest-joined local broadcast (the camera), since requests on two
	// tracks could arrive out of order and replay an older one. Stacking order changes; this doesn't.
	#carrier(): Signal<Peers.Moves> | undefined {
		for (const tile of this.#props.joined.values()) {
			if (tile.source.role === "publish") return tile.source.location.peers.positions;
		}
		return undefined;
	}
}

// Where `point` falls within `tile`, from 0 to 1 on each axis.
function within(tile: Tile, point: Vector): Vector {
	const bounds = tile.bounds.peek();
	return Vector.create((point.x - bounds.position.x) / bounds.size.x, (point.y - bounds.position.y) / bounds.size.y);
}

function middle(a: Vector, b: Vector): Vector {
	return a.add(b).div(2);
}

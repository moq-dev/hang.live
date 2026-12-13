import { Effect, Signal } from "@moq/signals";
import Settings from "../settings";
import { Audio } from "./audio";
import { type Canvas, fade, timestamp } from "./canvas";
import { Chat } from "./chat";
import { Debug } from "./debug";
import type { FakeBroadcast } from "./fake";
import { Bounds, targetPixels, Vector } from "./geometry";
import type { HangLocalSource } from "./local";
import * as Meme from "./meme";
import type * as Metadata from "./metadata";
import { Name } from "./name";
import { Deform } from "./physics";
import type { Sound } from "./sound";
import { Video } from "./video";
import { WatchBroadcast } from "./watch";

// Anything a tile can show: a remote broadcast, one of ours, or a demo fake.
export type BroadcastSource = WatchBroadcast | HangLocalSource | FakeBroadcast;

// Catalog.Position but all fields are required.
type Position = {
	x: number;
	y: number;
	z: number;
	s: number;
};

// What a tile is built from.
export interface BroadcastProps<T extends BroadcastSource = BroadcastSource> {
	/** Where the broadcast sits beneath the room. */
	path: string;
	source: T;
	canvas: Canvas;
	sound: Sound;
	scale: Signal<number>;
}

// One tile in the room: a broadcast's placement, video, audio, chat, and name.
export class Broadcast<T extends BroadcastSource = BroadcastSource> {
	readonly path: string;
	source: T;
	canvas: Canvas;

	audio: Audio;
	video: Video;
	chat: Chat;
	name: Name;
	debug: Debug;

	// The current chat message, if any.
	message = new Signal<HTMLElement | undefined>(undefined);

	bounds: Signal<Bounds>; // 0 to canvas
	velocity = Vector.create(0, 0); // in pixels per ?

	// Drag point in normalized coordinates (0-1) relative to the broadcast
	dragPoint = new Signal<Vector>(Vector.create(0.5, 0.5));

	// Drag and zoom wobble, decaying independently from the physics velocity.
	deform = new Deform();

	// Zoom center point in normalized coordinates (0-1) relative to the broadcast
	zoomCenter = new Signal<Vector>(Vector.create(0.5, 0.5));

	visible: Signal<boolean>;

	// The target position of the broadcast, while bounds contains the actual position.
	// This is separate from the source's location window so we can temporarily use our own value.
	// After we learn the real position over the network, we'll replace it.
	position: Signal<Position>;

	/** Where peers' drags hold this window right now, by sender, streamed over datagrams until the snapshot catches up. */
	holds = new Signal<ReadonlyMap<object, Metadata.Position>>(new Map());

	// The meme video/audio we're rendering, if any.
	meme = new Signal<Meme.AV | undefined>(undefined);

	scale: Signal<number>; // room scale, 1 is 100%
	zoom = new Signal<number>(1.0); // local zoom, 1 is 100%

	online = new Signal<boolean>(true); // false is offline, true is online
	#onlineTransition: DOMHighResTimeStamp = 0;

	// Computed opacity based on online fade-in/fade-out (0-1)
	opacity: number = 1;

	signals = new Effect();

	constructor(props: BroadcastProps<T>) {
		this.path = props.path;
		this.source = props.source;
		this.canvas = props.canvas;
		this.visible = new Signal(true); // TODO
		this.scale = props.scale;

		// Unless provided, start them at the center of the screen with a tiiiiny bit of variance to break ties.
		const start = () => (Math.random() - 0.5) / 100;
		const position = {
			x: start(),
			y: start(),
			z: 0,
			s: 1,
		};

		this.position = new Signal(position);

		this.video = new Video(this);
		this.audio = new Audio(this, props.sound);
		this.chat = new Chat(this);
		this.name = new Name(this);
		this.debug = new Debug(this);

		const viewport = this.canvas.viewport.peek();

		let startPosition = Vector.create(position.x, position.y);
		if (position.x === 0 && position.y === 0) {
			// If we're in the center, avoid dividing by zero.
			startPosition = Vector.create(Math.random() - 0.5, Math.random() - 0.5);
		}

		// Normalize to find the closest edge of the screen.
		startPosition = startPosition.normalize().mult(viewport.length()).add(viewport.div(2));

		this.bounds = new Signal(new Bounds(startPosition, this.video.targetSize.peek()));

		this.signals.run(this.#runLocation.bind(this));
		this.signals.run(this.#runChat.bind(this));
		if (this.source instanceof WatchBroadcast) this.signals.run(this.#runTarget.bind(this, this.source));
	}

	// Load the broadcaster's position from the network.
	#runLocation(effect: Effect) {
		if (!effect.get(this.visible)) {
			// Change the target position to somewhere outside the screen.
			this.position.update((prev) => {
				let away = Vector.create(prev.x, prev.y).normalize();
				// A tile at the exact center has no direction to leave in, so it leaves downward.
				if (away.length() === 0) away = Vector.create(0, 1);
				const offscreen = away.mult(2);
				return { ...prev, x: offscreen.x, y: offscreen.y };
			});

			return;
		}

		// Update the target position from the network.
		const location = effect.get(this.source.location.window.position);
		if (!location) return;

		this.position.update((prev) => {
			return {
				...prev,
				x: location.x ?? prev.x,
				y: location.y ?? prev.y,
				z: location.z ?? prev.z,
				s: location.s ?? prev.s,
			};
		});
	}

	#runChat(effect: Effect) {
		const msg = effect.get(this.source.chat.message.latest);
		if (!msg) return;

		// First, try to match the message to a known video/sound file.
		if (msg.startsWith("/")) {
			const memeName = msg.slice(1);

			const meme = Meme.load(memeName);
			if (meme) {
				// NOTE: We only do this on a new meme so the previous one keeps playing during chat.
				this.meme.update((prev) => {
					if (prev && "element" in prev) {
						prev.element.pause();
					}
					return meme;
				});

				return;
			}
		}

		effect.spawn(async () => {
			// Parse the markdown into sanitized HTML using a background WebWorker.
			// Raced so the next message reruns this at once instead of waiting behind a stale parse.
			const parsed = await effect.race([this.chat.parse(msg)]);
			if (!parsed) return;

			effect.set(this.message, parsed);
			void this.audio.sound.notification("chat");
		});
	}

	// Decides the simulcast size to use based on the number of pixels.
	#runTarget(source: WatchBroadcast, effect: Effect) {
		const display = effect.get(source.video.display);
		if (!display) return;

		const scale = effect.get(this.scale);
		const zoom = effect.get(this.zoom);
		const ratio = effect.get(Settings.render.scale);

		effect.set(source.video.target, { pixels: targetPixels(display, scale, zoom, ratio) });
	}

	// Update the time-based fades for a frame at `now`.
	tick(now: DOMHighResTimeStamp) {
		this.video.tick(now);

		this.opacity = fade(this.online.peek(), this.#onlineTransition, now);
	}

	/**
	 * Keep `root`, an element floating over the canvas, stacked with this tile and placed by `place` from the
	 * tile's and the canvas's page rectangles whenever the tile moves, the canvas resizes, or the page scrolls.
	 * Returns a function that places it again now, for when its own size changes.
	 */
	overlay(effect: Effect, root: HTMLElement, place: (tile: DOMRect, canvas: DOMRect) => void): () => void {
		const update = () => place(this.canvas.page(this.bounds.peek()), this.canvas.element.getBoundingClientRect());

		effect.run((effect) => {
			effect.get(this.bounds);
			effect.get(this.canvas.viewport);
			update();
		});
		effect.event(window, "scroll", update, { passive: true });

		effect.run((effect) => {
			root.style.zIndex = `${100 + effect.get(this.position).z}`;
		});

		return update;
	}

	// Advance the physics by one fixed step.
	step() {
		this.audio.tick();
		this.deform.step();

		const bounds = this.bounds.peek();
		const viewport = this.canvas.viewport.peek();

		const targetPosition = this.position.peek();

		// Guide the body towards the target position with a bit of force.
		const target = Vector.create((targetPosition.x + 0.5) * viewport.x, (targetPosition.y + 0.5) * viewport.y);

		// Make sure the target position is within the viewport.
		target.x = Math.max(0, Math.min(target.x, viewport.x));
		target.y = Math.max(0, Math.min(target.y, viewport.y));

		const middle = bounds.middle();
		const force = target.sub(middle);
		this.velocity = this.velocity.add(force);

		const PADDING = 32;

		const top = PADDING - bounds.position.y;
		const down = bounds.position.y + bounds.size.y - viewport.y + PADDING;
		const left = PADDING - bounds.position.x;
		const right = bounds.position.x + bounds.size.x - viewport.x + PADDING;

		if (top > 0) {
			if (down > 0) {
				// Do nothing, this element is huge.
			} else {
				this.velocity.y += top;
			}
		} else if (down > 0) {
			this.velocity.y -= down;
		}

		if (left > 0) {
			if (right > 0) {
				// Do nothing, this element is huge.
			} else {
				this.velocity.x += left;
			}
		} else if (right > 0) {
			this.velocity.x -= right;
		}

		// Apply everything now.
		const targetSize = this.video.targetSize.peek().mult(this.zoom.peek() * this.scale.peek());

		const dz = (targetPosition.s - this.zoom.peek()) * 0.1;
		if (Math.abs(dz) >= 0.002) {
			this.zoom.update((prev) => prev + dz);
		}

		// Apply the velocity and size.
		const dx = this.velocity.x / 50;
		const dy = this.velocity.y / 50;
		const dw = (targetSize.x - bounds.size.x) / 10;
		const dh = (targetSize.y - bounds.size.y) / 10;

		// Only update the bounds if there's a significant change, to avoid recalculating minutiae.
		if (Math.abs(dx) >= 0.05 || Math.abs(dy) >= 0.05 || Math.abs(dw) >= 0.05 || Math.abs(dh) >= 0.05) {
			this.bounds.mutate((bounds) => {
				bounds.size.x += dw;
				bounds.size.y += dh;
				bounds.position.x += dx;
				bounds.position.y += dy;
			});
		}

		// Pan the audio left or right based on the position.
		// If a broadcast is visible, then it will be between -0.5 and 0.5.
		const pan = bounds.middle().x / viewport.x - 0.5;
		this.audio.pan.set(Math.min(Math.max(pan, -1), 1));

		// Slow down the velocity for the next frame.
		this.velocity = this.velocity.mult(0.5);
	}

	// Called when online status changes to trigger fade transition
	setOnline(online: boolean) {
		this.online.set(online);
		this.#onlineTransition = timestamp();
	}

	close() {
		this.signals.close();
		this.audio.close();
		this.chat.close();
		this.name.close();
		this.debug.close();

		// NOTE: Don't close the source broadcast; we need it for the local preview.
		// this.source.close();
	}
}

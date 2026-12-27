import * as Clock from "@moq/clock";
import type * as Moq from "@moq/net";
import { Effect, Signal } from "@moq/signals";
import { whileAlone } from "./alone";
import { Cabinet } from "./cabinet";
import type { Canvas } from "./canvas";
import { NetworkDebug } from "./debug";
import { Game, type Input } from "./game";
import type { Local } from "./local";
import { Locator } from "./locator";
import { offer } from "./offer";
import * as Peers from "./peers";
import { Remotes } from "./remotes";
import type { Sound } from "./sound";
import { Space } from "./space";
import { WakeLock } from "./wakelock";
import { WatchBroadcast } from "./watch";

// The path of the game's tile, which no participant can hold since theirs name an identity and a kind.
const GAME_TILE = "game";

// What a room needs: the relay connection, canvas, sound, and our own broadcasts.
interface RoomProps {
	connection: Moq.Connection;
	canvas: Canvas;
	sound: Sound;
	local: Local;
	/** The MoQ Boy relay whose game a lone visitor is offered, or undefined for none. */
	demo?: string;
}

// A joined room, which watches every peer and lays them out beside our own tiles.
export class Room {
	connection: Moq.Connection;
	local: Local;
	space: Space;
	/** The remote participants, one per identity however many broadcasts each publishes. */
	remotes: Remotes;
	/** Watched audio contexts waiting for a visitor gesture. Each player owns its own context. */
	readonly suspended = new Signal(new Set<AudioContext>());

	// Whether the visitor turned the game down, for as long as they stay in this room.
	#declined = new Signal(false);
	// Whether the visitor has played it.
	#played = new Signal(false);

	#signals = new Effect();

	constructor(props: RoomProps) {
		const { demo } = props;
		this.connection = props.connection;
		this.local = props.local;
		this.space = new Space(props.canvas, props.sound);

		const network = new NetworkDebug(this.connection, this.space.debugs);
		this.#signals.cleanup(() => network.close());

		// Our camera's tile is up for as long as we're in the room, and our screen's while we share it.
		for (const [source, shown] of [
			[this.local.camera, () => true],
			[this.local.share, (effect: Effect) => !!effect.get(this.local.screen.out.source)],
		] as const) {
			this.#signals.run((effect) => {
				if (!shown(effect)) return;

				const path = effect.get(source.name);
				const broadcast = this.space.add(path, source);
				effect.cleanup(() => void this.space.remove(path));

				// Point out the new tile, briefly.
				const locator = new Locator(broadcast);
				effect.cleanup(() => locator.close());
				effect.timer(() => locator.close(), Clock.Duration.millis(8000));
				// Someone who started a game found their way around, and the arrow would cover it.
				effect.run((effect) => {
					if (effect.get(this.#played)) locator.close();
				});
			});
		}

		// The connection URL already carries the room, so the whole origin is the room.
		this.remotes = new Remotes({
			origin: this.connection.origin,
			identity: this.local.identity,
			enabled: true,
			watch: (effect, path) => {
				const watch = this.#addRemote(effect, path);
				effect.cleanup(() => void this.space.remove(path).then((source) => source?.close()));
				effect.run((effect) => {
					// The player deliberately suspends its idle graph when the audio track disappears.
					if (!effect.get(watch.audio.active)) return;
					const context = effect.get(watch.audio.root)?.context;
					if (!(context instanceof AudioContext)) return;

					const remove = () => this.suspended.mutate((contexts) => contexts.delete(context));
					const update = () => {
						// Safari can also interrupt an active context, for example during a call.
						if (context.state === "running" || context.state === "closed") remove();
						else this.suspended.mutate((contexts) => contexts.add(context));
					};
					effect.event(context, "statechange", update);
					effect.cleanup(remove);
					update();
				});
				return watch.user.name;
			},
		});

		// Keep one lock across changes of device, participant, or tile order while the call stays active.
		const active = this.#signals.computed((effect) => {
			if (!effect.get(this.space.canvas.visible)) return false;
			return (
				!!effect.get(this.local.webcam.out.source) ||
				!!effect.get(this.local.microphone.out.source) ||
				!!effect.get(this.local.screen.out.source) ||
				effect.get(this.remotes.names).size > 0 ||
				effect.get(this.space.ordered).some(({ source }) => source.role === "game" && effect.get(source.live))
			);
		});
		const wakeLock = new WakeLock(active);
		this.#signals.cleanup(() => wakeLock.close());

		if (demo) this.#signals.run(this.#runGame.bind(this, demo));

		this.#signals.run((effect) => {
			if (effect.get(this.local.webcam.out.source) || effect.get(this.local.microphone.out.source)) {
				void this.space.sound
					.notification("select")
					.catch((err) => console.warn("notification sound failed", err));
			}
		});

		this.#signals.run((effect) => {
			if (effect.get(this.local.screen.out.source)) {
				void this.space.sound
					.notification("select")
					.catch((err) => console.warn("notification sound failed", err));
			}
		});
	}

	// Offer a lone visitor a game, connecting to it only once they ask.
	#runGame(relay: string, effect: Effect) {
		if (effect.get(this.#declined)) return;

		whileAlone(effect, { origin: this.connection.origin, names: this.remotes.names }, (effect) => {
			const asked = new Signal<Input | undefined>(undefined);
			effect.run((effect) => {
				const input = effect.get(asked);
				if (input) this.#playGame(relay, input, () => asked.set(undefined), effect);
				else offer(effect, { play: (input) => asked.set(input), dismiss: () => this.#declined.set(true) });
			});
		});
	}

	// Connect to the game and hand it to a visitor who asked with `input`, until they `stop`.
	#playGame(relay: string, input: Input, stop: () => void, effect: Effect) {
		const game = new Game({ relay, video: this.space.canvas.visible, audio: this.space.sound.enabled });
		let left: Promise<unknown> = Promise.resolve();
		let started = false;

		// Register before the child effect so its LIFO cleanup runs after the tile starts leaving.
		effect.cleanup(() => void left.then(() => game.close()));

		// The tile waits for the first frame, and gives way to the same line again if the demo goes down.
		effect.run((effect) => {
			if (!effect.get(game.live)) {
				offer(effect, { dismiss: stop });
				return;
			}
			const tile = this.space.add(GAME_TILE, game);
			// Beside the visitor's own tile, or below it in a tall window, clear of the arrow that points it out.
			const viewport = this.space.canvas.viewport.peek();
			const beside = viewport.x > viewport.y ? { x: -0.2, y: 0 } : { x: 0, y: 0.2 };
			tile.position.update((prev) => ({ ...prev, ...beside }));
			const cabinet = new Cabinet(tile, stop);
			// They asked to play, so hand it over, unless they moved on to something else while it connected.
			const idle = !document.activeElement || document.activeElement === document.body;
			if (!started && idle) game.input.set(input);
			started = true;
			effect.cleanup(() => {
				cabinet.close();
				left = this.space.remove(GAME_TILE);
			});
		});

		effect.run((effect) => {
			if (effect.get(game.input)) this.#played.set(true);
		});
	}

	#addRemote(effect: Effect, path: Moq.Path.Valid): WatchBroadcast {
		const watch = new WatchBroadcast({
			connection: this.connection,
			name: path,
			audio: this.space.sound.enabled,
			video: this.space.canvas.visible,
		});

		// Follow the moves this peer asks of each local window, while Remote Control allows it.
		for (const local of [this.local.camera, this.local.share]) {
			const target = local.location.window;
			const inbox = new Peers.Inbox(target);
			effect.cleanup(() => inbox.close());

			effect.run((effect) => {
				const handle = effect.get(target.handle);
				const movable = effect.get(target.movable);
				const request = handle && movable ? effect.get(watch.location.peers.positions)?.[handle] : undefined;
				inbox.receive(request);
			});
		}

		this.space.add(path, watch);
		return watch;
	}

	close() {
		this.#signals.close();
		this.remotes.close();
		this.space.close();
		this.suspended.set(new Set());
	}
}

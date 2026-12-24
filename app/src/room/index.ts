import * as Clock from "@moq/clock";
import type * as Moq from "@moq/net";
import { Effect, Signal } from "@moq/signals";
import { whileAlone } from "./alone";
import { Cabinet } from "./cabinet";
import type { Canvas } from "./canvas";
import { NetworkDebug } from "./debug";
import { Game } from "./game";
import { Local } from "./local";
import { Locator } from "./locator";
import * as Peers from "./peers";
import { Remotes } from "./remotes";
import type { Sound } from "./sound";
import { Space } from "./space";
import { WatchBroadcast } from "./watch";

// The path of the game's tile, which no participant can hold since theirs name an identity and a kind.
const GAME_TILE = "game";

// What a room needs: the relay connection, canvas, sound, and our own broadcasts.
interface RoomProps {
	connection: Moq.Connection;
	canvas: Canvas;
	sound: Sound;
	local: Local;
	/** The MoQ Boy relay whose game keeps a lone visitor company, or undefined for none. */
	demo?: string;
}

// A joined room, which watches every peer and lays them out beside our own tiles.
export class Room {
	connection: Moq.Connection;
	local: Local;
	space: Space;
	/** The remote participants, one per identity however many broadcasts each publishes. */
	remotes: Remotes;

	// Whether the visitor hid the game, for as long as they stay in this room.
	#hidden = new Signal(false);
	// Whether the visitor has played it.
	#played = new Signal(false);

	#signals = new Effect();

	constructor(props: RoomProps) {
		const { demo } = props;
		this.connection = props.connection;
		this.local = props.local;
		this.space = new Space(props.canvas, props.sound);

		const network = new NetworkDebug(this.connection);
		this.#signals.cleanup(() => network.close());

		// Our camera's tile is up for as long as we're in the room, and our screen's while we share it.
		for (const [source, shown] of [
			[this.local.camera, () => true],
			[this.local.share, (effect: Effect) => !!effect.get(this.local.screen.out.source)],
		] as const) {
			this.#signals.run((effect) => {
				if (!effect.get(Local.join) || !shown(effect)) return;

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
			enabled: Local.join,
			watch: (effect, path) => {
				const watch = this.#addRemote(path);
				effect.cleanup(() => void this.space.remove(path).then((source) => source?.close()));
				return watch.user.name;
			},
		});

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

	// Keep a lone visitor company with a game, connecting to it only once we know nobody else is here.
	#runGame(relay: string, effect: Effect) {
		if (!effect.get(Local.join) || effect.get(this.#hidden)) return;

		whileAlone(effect, { origin: this.connection.origin, names: this.remotes.names }, (effect) =>
			this.#playGame(relay, effect),
		);
	}

	#playGame(relay: string, effect: Effect) {
		const game = new Game({ relay, video: this.space.canvas.visible, audio: this.space.sound.enabled });
		let left: Promise<unknown> = Promise.resolve();

		// The tile waits for the first frame, so a visitor sees nothing at all while the demo is down.
		effect.run((effect) => {
			if (!effect.get(game.live)) return;
			const tile = this.space.add(GAME_TILE, game);
			// Beside the visitor's own tile, or below it in a tall window, clear of the arrow that points it out.
			const viewport = this.space.canvas.viewport.peek();
			const beside = viewport.x > viewport.y ? { x: -0.2, y: 0 } : { x: 0, y: 0.2 };
			tile.position.update((prev) => ({ ...prev, ...beside }));
			const cabinet = new Cabinet(tile, () => this.#hidden.set(true));
			effect.cleanup(() => {
				cabinet.close();
				left = this.space.remove(GAME_TILE);
			});
		});

		effect.run((effect) => {
			if (effect.get(game.input)) this.#played.set(true);
		});

		// Registered last, so the tile above has started leaving; its last frame shows until it's gone.
		effect.cleanup(() => void left.then(() => game.close()));
	}

	#addRemote(path: Moq.Path.Valid): WatchBroadcast {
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
			watch.signals.cleanup(() => inbox.close());

			watch.signals.run((effect) => {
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
	}
}

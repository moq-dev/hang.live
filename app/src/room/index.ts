import * as Clock from "@moq/clock";
import * as Moq from "@moq/net";
import { type Member, Room as MoqRoom, type Remote } from "@moq/room";
import { type Dispose, Effect, Signal } from "@moq/signals";
import Settings from "../settings";
import { whileAlone } from "./alone";
import { Cabinet } from "./cabinet";
import type { Canvas } from "./canvas";
import { Game, type Input } from "./game";
import type { Local } from "./local";
import { Locator } from "./locator";
import { fallbackName } from "./name";
import { offer } from "./offer";
import * as Peers from "./peers";
import { Space } from "./space";
import { PeerVolumes } from "./volume";
import { WakeLock } from "./wakelock";
import { WatchBroadcast } from "./watch";

// The path of the game's tile, which no participant can hold since theirs name an identity and a kind.
const GAME_TILE = "game";

// What a room needs: the relay connection, canvas, and our own broadcasts.
interface RoomProps {
	connection: Moq.Connection;
	canvas: Canvas;
	local: Local;
	/** The MoQ Boy relay whose game a lone visitor is offered, or undefined for none. */
	demo?: string;
}

// A joined room, which watches every peer and lays them out beside our own tiles.
export class Room {
	connection: Moq.Connection;
	local: Local;
	space: Space;
	/** One name per participant, even while they share a screen. */
	readonly names = new Signal(new Map<Moq.Path.Valid, string>());
	/** Watched audio contexts waiting for a visitor gesture. Each player owns its own context. */
	readonly suspended = new Signal(new Set<AudioContext>());

	// Whether the visitor turned the game down, for as long as they stay in this room.
	#declined = new Signal(false);
	// Whether the visitor has played it.
	#played = new Signal(false);
	// Whom the visitor muted or turned down, for as long as they stay in this room.
	#volumes = new PeerVolumes();

	#signals = new Effect();

	constructor(props: RoomProps) {
		const { demo } = props;
		this.connection = props.connection;
		this.local = props.local;
		this.space = new Space(props.canvas);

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
		const room = new MoqRoom({
			origin: this.connection.origin,
			identity: this.local.identity,
			viewers: this.connection.viewers,
		});
		this.#signals.cleanup(() => room.close());

		// Keep existing tiles and their placement when someone else joins or leaves.
		const mounted = new Map<Remote, Dispose>();
		this.#signals.run((effect) => {
			const remotes = effect.get(room.out.remotes);
			for (const [remote, dispose] of mounted) {
				if (remotes.get(remote.identity) === remote) continue;
				dispose();
				mounted.delete(remote);
			}
			for (const remote of remotes.values()) {
				if (mounted.has(remote)) continue;
				mounted.set(
					remote,
					this.#signals.run((effect) => this.#remote(effect, remote)),
				);
			}
		});

		// Keep one lock across changes of device, participant, or tile order while the call stays active.
		const active = this.#signals.computed((effect) => {
			if (!effect.get(this.space.canvas.visible)) return false;
			return (
				!!effect.get(this.local.webcam.out.source) ||
				!!effect.get(this.local.microphone.out.source) ||
				!!effect.get(this.local.screen.out.source) ||
				effect.get(this.names).size > 0 ||
				effect.get(this.space.ordered).some(({ source }) => source.role === "game" && effect.get(source.live))
			);
		});
		const wakeLock = new WakeLock(active);
		this.#signals.cleanup(() => wakeLock.close());

		if (demo) this.#signals.run(this.#runGame.bind(this, demo));
	}

	// Offer a lone visitor a game, connecting to it only once they ask.
	#runGame(relay: string, effect: Effect) {
		if (effect.get(this.#declined)) return;

		whileAlone(effect, { origin: this.connection.origin, names: this.names }, (effect) => {
			const asked = new Signal<Input | undefined>(undefined);
			const restart = new Signal(0);
			effect.run((effect) => {
				effect.get(restart);
				const input = effect.get(asked);
				if (input) {
					const stop = () => asked.set(undefined);
					this.#playGame(relay, input, stop, () => restart.update((n) => n + 1), effect);
				} else offer(effect, { play: (input) => asked.set(input), dismiss: () => this.#declined.set(true) });
			});
		});
	}

	// Connect to the game and hand it to a visitor who asked with `input`, until they `stop`.
	#playGame(relay: string, input: Input, stop: () => void, restart: () => void, effect: Effect) {
		const game = new Game({ relay, video: this.space.canvas.visible, audio: Settings.audio.enabled });
		let left: Promise<unknown> = Promise.resolve();
		let started = false;

		// Register before the child effect so its LIFO cleanup runs after the tile starts leaving.
		effect.cleanup(() => {
			// Silence the player immediately while its last picture fades.
			game.sound.set(false);
			void left.then(() => game.close());
		});

		// The tile waits for the first frame, and gives way to the same line again if the demo goes down.
		effect.run((effect) => {
			if (!effect.get(game.live)) {
				const error = effect.get(game.error);
				const retry = error
					? error instanceof Moq.Errors.RefusedRedirect
						? restart
						: () => game.retry()
					: undefined;
				offer(effect, { retry, dismiss: stop });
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

	#remote(effect: Effect, remote: Remote) {
		const { identity, out } = remote;
		this.names.mutate((names) => names.set(identity, fallbackName(identity)));
		effect.cleanup(() => this.names.mutate((names) => names.delete(identity)));
		for (const slot of [out.camera, out.screen]) {
			effect.run((effect) => {
				const member = effect.get(slot);
				if (!member) return;
				const watch = this.#addRemote(effect, member);
				// A screen has its own tile label. Keep the last camera name across reconnects.
				if (member.kind === "camera") {
					effect.watch(watch.user.name, (name) => {
						if (name) this.names.mutate((names) => names.set(identity, name));
					});
				}
			});
		}
	}

	#addRemote(effect: Effect, member: Member) {
		const watch = new WatchBroadcast({
			member,
			connection: this.connection,
			visible: this.space.canvas.visible,
			...this.#volumes.use(effect, member.path),
		});
		this.space.add(member.path, watch);
		effect.cleanup(() => {
			// The room closes the original member on departure. Stop a retry's replacement just as soon.
			watch.member.close();
			void this.space.remove(member.path).then(() => watch.close());
		});

		effect.run((effect) => {
			// An idle or muted player must not ask the visitor to unlock its suspended graph.
			if (effect.get(member.muted) || !effect.get(watch.audio.active)) return;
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
		return watch;
	}

	close() {
		this.#signals.close();
		this.space.close();
		this.suspended.set(new Set());
	}
}

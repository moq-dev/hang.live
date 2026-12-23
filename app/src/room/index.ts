import * as Clock from "@moq/clock";
import type * as Moq from "@moq/net";
import { Effect } from "@moq/signals";
import type { Canvas } from "./canvas";
import { NetworkDebug } from "./debug";
import { Local } from "./local";
import { Locator } from "./locator";
import * as Peers from "./peers";
import { Remotes } from "./remotes";
import type { Sound } from "./sound";
import { Space } from "./space";
import { WatchBroadcast } from "./watch";

// What a room needs: the relay connection, canvas, sound, and our own broadcasts.
interface RoomProps {
	connection: Moq.Connection;
	canvas: Canvas;
	sound: Sound;
	local: Local;
}

// A joined room, which watches every peer and lays them out beside our own tiles.
export class Room {
	connection: Moq.Connection;
	local: Local;
	space: Space;
	/** The remote participants, one per identity however many broadcasts each publishes. */
	remotes: Remotes;

	#signals = new Effect();

	constructor(props: RoomProps) {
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

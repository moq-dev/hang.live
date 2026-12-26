import type { Duration } from "@moq/clock";
import type * as Catalog from "@moq/hang/catalog";
import type * as Moq from "@moq/net";
import { Metadata } from "@moq/room";
import { Effect, type Getter, Signal } from "@moq/signals";
import * as Watch from "@moq/watch";
import { type ChatFields, consumeExtras, type LocationFields } from "./metadata";

/** Which remote broadcast to watch, and whether to download its audio and video. */
interface WatchBroadcastProps {
	connection: Moq.Connection;
	name: Moq.Path.Valid;
	/** Download and decode audio while true. */
	audio: Getter<boolean>;
	/** Download and decode video while true. */
	video: Getter<boolean>;
}

/** One player and the user details read from its broadcast, both replaced together by a retry. */
interface Playback {
	player: Watch.Player;
	user: WatchBroadcast["user"];
}

/**
 * One remote broadcast: a headless `Watch.Player` plus hang.live location/chat extras.
 *
 * Hang paints frames with its own WebGL renderer and routes audio through its own spatial graph,
 * so the player gets no canvas and its speaker output stays silent.
 */
export class WatchBroadcast {
	readonly role = "watch" as const;
	readonly name: Moq.Path.Valid;
	readonly connection: Moq.Connection;
	/** This tile's slice of the connection's receive estimate in bits per second, once there is one. */
	readonly grant: Getter<number | undefined>;

	/** Where the broadcast stands, such as offline or refused. */
	readonly status: Getter<Watch.Status | undefined>;

	// Bumped to replace the player.
	readonly #attempt = new Signal(0);
	readonly #playback = new Signal<Playback | undefined>(undefined);
	readonly #frames = new Signal<Watch.Fanout<VideoFrame> | undefined>(undefined);
	readonly #target = new Signal<Watch.Video.Target | undefined>(undefined);
	readonly #flip = new Signal(false);

	readonly location: LocationFields;
	/** Whether the peer publishes where its tile sits; a tile from a tool outside Hang is placed only locally. */
	readonly located: Getter<boolean>;
	readonly chat: ChatFields;
	readonly user: {
		name: Getter<string | undefined>;
		avatar: Getter<string | undefined>;
		color: Getter<string | undefined>;
	};
	readonly video: {
		frame: Getter<VideoFrame | undefined>;
		display: Getter<{ width: number; height: number } | undefined>;
		catalog: Getter<Catalog.Video | undefined>;
		target: Signal<Watch.Video.Target | undefined>;
		active: Getter<string | undefined>;
		/** Why decoding stopped for good, until a retry or another source. */
		error: Getter<Error | undefined>;
		/** Why this browser can play none of the renditions. */
		unsupported: Getter<Error | undefined>;
		/** Whether playback waits on a picture, its first or one overdue by half a second. */
		stalled: Getter<boolean | undefined>;
		stats: Getter<Watch.Video.Stats | undefined>;
		flip: Signal<boolean>;
	};
	readonly audio: {
		root: Getter<AudioNode | undefined>;
		catalog: Getter<Catalog.Audio | undefined>;
		active: Getter<string | undefined>;
		/** Why decoding stopped for good, until a retry or another source. */
		error: Getter<Error | undefined>;
		/** Why this browser can play none of the renditions. */
		unsupported: Getter<Error | undefined>;
		stats: Getter<Watch.Audio.Stats | undefined>;
		/** How much buffer late arrivals need, while decoding. */
		jitter: Getter<Duration | undefined>;
	};

	readonly signals = new Effect();

	constructor(props: WatchBroadcastProps) {
		this.name = props.name;
		this.connection = props.connection;

		const visible = new Signal<Watch.Video.Visible>("never");
		const muted = new Signal(true);
		this.signals.run((effect) => visible.set(effect.get(props.video) ? "always" : "never"));
		this.signals.run((effect) => muted.set(!effect.get(props.audio)));

		this.signals.run((effect) => this.#play(effect, visible, muted));

		this.grant = this.#follow(({ player }) => player.out.grant);
		this.status = this.#follow(({ player }) => player.broadcast.out.status);

		// Only WebTransport carries datagrams; over the WebSocket fallback, windows move on release instead.
		const datagrams = new Signal(false);
		this.signals.run((effect) => datagrams.set(effect.get(props.connection.transport) === "webtransport"));
		const out = {
			catalog: this.#follow(({ player }) => player.broadcast.out.catalog),
			active: this.#follow(({ player }) => player.broadcast.out.active),
		};
		const extras = consumeExtras({ out }, datagrams);
		this.signals.cleanup(() => extras.close());

		this.location = extras.location;
		this.located = extras.located;
		this.chat = extras.chat;
		this.user = {
			name: this.#follow(({ user }) => user.name),
			avatar: this.#follow(({ user }) => user.avatar),
			color: this.#follow(({ user }) => user.color),
		};

		this.video = {
			frame: Watch.latestFrame(this.signals, this.#frames),
			display: this.#follow(({ player }) => player.video.out.display),
			catalog: this.#follow(({ player }) => player.video.source.out.catalog),
			target: this.#target,
			active: this.#follow(({ player }) => player.video.source.out.track),
			error: this.#follow(({ player }) => player.video.out.error),
			unsupported: this.#follow(({ player }) => player.video.source.out.error),
			stalled: this.#follow(({ player }) => player.video.out.stalled),
			stats: this.#follow(({ player }) => player.video.out.stats),
			flip: this.#flip,
		};
		this.audio = {
			root: this.#follow(({ player }) => player.audio.out.root),
			catalog: this.#follow(({ player }) => player.audio.source.out.catalog),
			active: this.#follow(({ player }) => player.audio.source.out.track),
			error: this.#follow(({ player }) => player.audio.out.error),
			unsupported: this.#follow(({ player }) => player.audio.source.out.error),
			stats: this.#follow(({ player }) => player.audio.out.stats),
			jitter: this.#follow(({ player }) => player.audio.out.jitter),
		};

		this.signals.run((effect) => {
			this.#flip.set(effect.get(this.video.catalog)?.flip ?? false);
		});

		// A decode failure otherwise only shows as a frozen avatar or silence.
		for (const [kind, error] of [
			["video", this.video.error],
			["audio", this.audio.error],
		] as const) {
			this.signals.run((effect) => {
				const err = effect.get(error);
				if (err) console.error(`${props.name}: ${kind} decode failed:`, err);
			});
		}
	}

	// Play the broadcast until the next retry.
	#play(effect: Effect, visible: Getter<Watch.Video.Visible>, muted: Getter<boolean>) {
		effect.get(this.#attempt);

		const player = new Watch.Player({
			origin: this.connection.origin,
			name: this.name,
			// The roster keeps a peer across our reconnect, so follow it onto the new session rather than request it once.
			follow: true,
			video: { target: this.#target, visible },
			audio: { muted, volume: 0 },
			// Share the connection's receive estimate with every other tile, so ABR and probing see the whole room.
			viewer: { viewers: this.connection.viewers },
		});
		effect.cleanup(() => player.close());

		const metadata = Metadata.consume(player.broadcast);
		effect.cleanup(() => metadata.close());
		effect.set(this.#playback, { player, user: metadata.user });

		// The fanout outlives any one picture, so when the decoder drops its picture (the peer turned the camera
		// off or went offline), subscribe afresh to release the held frame and show the avatar.
		effect.set(this.#frames, player.video.frames);
		const showing = effect.computed((effect) => effect.get(player.video.out.timestamp) !== undefined);
		effect.run((effect) => {
			if (effect.get(showing)) effect.cleanup(() => this.#frames.set(player.video.frames, true));
		});
	}

	// A readable of the current player that outlives it, so what reads this tile never notices a retry.
	#follow<T>(pick: (playback: Playback) => Getter<T> | undefined): Getter<T | undefined> {
		return this.signals.computed((effect) => {
			const playback = effect.get(this.#playback);
			const current = playback && pick(playback);
			return current && effect.get(current);
		});
	}

	/** Start over with a new player, since one whose decoder failed for good stays failed. */
	retry() {
		this.#attempt.update((prev) => prev + 1);
	}

	/** What was received and played of each rendition so far, by catalog ID. */
	feedback() {
		return this.#playback.peek()?.player.feedback() ?? {};
	}

	close() {
		this.signals.close();
	}
}

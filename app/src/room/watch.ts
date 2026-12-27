import type * as Clock from "@moq/clock";
import type * as Catalog from "@moq/hang/catalog";
import type * as Moq from "@moq/net";
import { Metadata } from "@moq/room";
import { Effect, type Getter, Signal } from "@moq/signals";
import * as Watch from "@moq/watch";
import { datagrams } from "./diagnostics";
import { type ChatFields, consumeExtras, type LocationFields } from "./metadata";

/** Which remote broadcast to watch, and whether to download its audio and video. */
interface WatchBroadcastProps {
	connection: Moq.Connection;
	name: Moq.Path.Valid;
	/** Download and decode audio while true. */
	audio: Getter<boolean>;
	/** Download and decode video while true. */
	video: Getter<boolean>;
	/** Whether the visitor muted this broadcast, which stops its audio alone. */
	muted?: Signal<boolean>;
	/** How loud the visitor hears it, from 0 to 1 of the room's volume. */
	volume?: Signal<number>;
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
	/** Whether this visitor muted the broadcast. */
	readonly muted: Signal<boolean>;
	/** This visitor's level for the broadcast, from 0 to 1 of the room's volume. */
	readonly volume: Signal<number>;
	/** How far playback trails the live edge. */
	readonly delay: Getter<Clock.Duration>;
	/** The broadcast's catalog, whose `sync.clock` maps media timestamps to the publisher's wall clock. */
	readonly catalog: Getter<Catalog.Root | undefined>;

	readonly #player: Watch.Player;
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
		error: Getter<Error | undefined>;
		stats: Getter<Watch.Video.Stats | undefined>;
		flip: Signal<boolean>;
	};
	readonly audio: {
		root: Getter<AudioNode | undefined>;
		catalog: Getter<Catalog.Audio | undefined>;
		active: Getter<string | undefined>;
		error: Getter<Error | undefined>;
		stats: Getter<Watch.Audio.Stats | undefined>;
		/** How much buffer late arrivals need, while decoding. */
		jitter: Watch.Audio.Decoder["out"]["jitter"];
	};

	readonly signals = new Effect();

	constructor(props: WatchBroadcastProps) {
		this.name = props.name;
		this.connection = props.connection;
		this.muted = props.muted ?? new Signal(false);
		this.volume = props.volume ?? new Signal(1);

		const visible = new Signal<Watch.Video.Visible>("never");
		const muted = new Signal(true);
		this.signals.run((effect) => visible.set(effect.get(props.video) ? "always" : "never"));
		this.signals.run((effect) => muted.set(!effect.get(props.audio) || effect.get(this.muted)));

		this.#player = new Watch.Player({
			origin: props.connection.origin,
			name: props.name,
			// The roster keeps a peer across our reconnect, so follow it onto the new session rather than request it once.
			follow: true,
			video: { target: this.#target, visible },
			audio: { muted, volume: 0 },
			// Share the connection's receive estimate with every other tile, so ABR and probing see the whole room.
			viewer: { viewers: props.connection.viewers },
		});
		this.signals.cleanup(() => this.#player.close());
		this.grant = this.#player.out.grant;
		this.delay = this.#player.sync.out.delay;
		this.catalog = this.#player.broadcast.out.catalog;

		const metadata = Metadata.consume(this.#player.broadcast);
		// Without datagrams, over the WebSocket fallback, windows move on release instead.
		const live = new Signal(false);
		this.signals.run((effect) => live.set(datagrams(effect.get(props.connection.transport))));
		const extras = consumeExtras(this.#player.broadcast, live);
		this.signals.cleanup(() => {
			metadata.close();
			extras.close();
		});

		this.location = extras.location;
		this.located = extras.located;
		this.chat = extras.chat;
		this.user = metadata.user;

		this.signals.run((effect) => {
			const catalog = effect.get(this.#player.video.source.out.catalog);
			this.#flip.set(catalog?.flip ?? false);
		});

		// The fanout outlives any one picture, so when the decoder drops its picture (the peer turned the camera
		// off or went offline), subscribe afresh to release the held frame and show the avatar.
		const frames = new Signal(this.#player.video.frames);
		const showing = this.signals.computed((effect) => effect.get(this.#player.video.out.timestamp) !== undefined);
		this.signals.run((effect) => {
			if (effect.get(showing)) effect.cleanup(() => frames.set(this.#player.video.frames, true));
		});

		this.video = {
			frame: Watch.latestFrame(this.signals, frames),
			display: this.#player.video.out.display,
			catalog: this.#player.video.source.out.catalog,
			target: this.#target,
			active: this.#player.video.source.out.track,
			error: this.#player.video.out.error,
			stats: this.#player.video.out.stats,
			flip: this.#flip,
		};
		this.audio = {
			root: this.#player.audio.out.root,
			catalog: this.#player.audio.source.out.catalog,
			active: this.#player.audio.source.out.track,
			error: this.#player.audio.out.error,
			stats: this.#player.audio.out.stats,
			jitter: this.#player.audio.out.jitter,
		};

		// A playback failure otherwise only shows as a frozen avatar or silence.
		for (const [kind, error] of [
			["video", this.video.error],
			["audio", this.audio.error],
		] as const) {
			this.signals.run((effect) => {
				const err = effect.get(error);
				if (err) console.error(`${props.name}: ${kind} playback failed:`, err);
			});
		}
	}

	/** What was received and played of each rendition so far, by catalog ID. */
	feedback() {
		return this.#player.feedback();
	}

	close() {
		this.signals.close();
	}
}

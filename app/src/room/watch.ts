import type * as Moq from "@moq/net";
import type { Member } from "@moq/room";
import { Derived, Effect, type Getter, Signal } from "@moq/signals";
import * as Watch from "@moq/watch";
import Settings from "../settings";
import { datagrams } from "./diagnostics";
import { consumeExtras } from "./metadata";
import type { PeerAudio } from "./volume";

interface WatchBroadcastProps extends PeerAudio {
	member: Member;
	connection: Moq.Connection;
	visible: Getter<boolean>;
}

/** A room member's media and metadata adapted for Hang's WebGL tile. The room owns the player. */
export class WatchBroadcast {
	readonly role = "watch" as const;
	readonly name;
	readonly connection;
	readonly member;
	readonly muted;
	readonly volume;
	readonly grant;
	readonly delay;
	readonly catalog;
	readonly location;
	readonly located;
	readonly chat;
	readonly user: Member["user"];
	readonly video;
	readonly audio;
	readonly #signals = new Effect();

	constructor({ member, connection, visible, muted, volume }: WatchBroadcastProps) {
		this.name = member.path;
		this.connection = connection;
		this.member = member;
		this.muted = muted;
		this.volume = volume;
		this.user = member.user;
		const { player } = member;
		this.grant = player.out.grant;
		this.delay = player.sync.out.delay;
		this.catalog = player.broadcast.out.catalog;

		// Hang paints into one WebGL canvas, so no individual player has a canvas to observe.
		this.#signals.watch(visible, (shown) => member.visible.set(shown ? "always" : "never"));
		this.#signals.run((effect) => member.muted.set(!effect.get(Settings.audio.enabled) || effect.get(muted)));
		this.#signals.run((effect) => member.volume.set(effect.get(Settings.audio.volume) * effect.get(volume)));
		member.pan.set(0);

		const extras = consumeExtras(player.broadcast, new Derived([connection.transport], datagrams));
		this.#signals.cleanup(() => extras.close());
		this.location = extras.location;
		this.located = extras.located;
		this.chat = extras.chat;

		// The fanout outlives any one picture. Resubscribe when the decoder drops its picture
		// to release the held frame and show the avatar.
		const { video, audio } = player;
		const frames = new Signal(video.frames);
		const showing = this.#signals.computed((effect) => effect.get(video.out.timestamp) !== undefined);
		this.#signals.run((effect) => {
			if (effect.get(showing)) effect.cleanup(() => frames.set(video.frames, true));
		});

		this.video = {
			frame: Watch.latestFrame(this.#signals, frames),
			display: video.out.display,
			catalog: video.source.out.catalog,
			target: member.target,
			active: video.source.out.track,
			error: video.out.error,
			stats: video.out.stats,
			flip: new Derived([video.source.out.catalog], (catalog) => catalog?.flip ?? false),
		};
		this.audio = {
			pan: member.pan,
			root: audio.out.root,
			catalog: audio.source.out.catalog,
			active: audio.source.out.track,
			error: audio.out.error,
			stats: audio.out.stats,
			jitter: audio.out.jitter,
		};

		for (const [kind, error] of [
			["video", this.video.error],
			["audio", this.audio.error],
		] as const) {
			this.#signals.watch(error, (err) => {
				if (err) console.error(`${member.path}: ${kind} playback failed:`, err);
			});
		}
	}

	/** What was received and played of each rendition so far, by catalog ID. */
	feedback() {
		return this.member.player.feedback();
	}

	close() {
		this.#signals.close();
	}
}

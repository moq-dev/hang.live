import { Duration } from "@moq/clock";
import type * as Moq from "@moq/net";
import { Member } from "@moq/room";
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

/** A room member's media and metadata adapted for Hang's WebGL tile. */
export class WatchBroadcast {
	readonly role = "watch" as const;
	readonly name;
	readonly connection;
	readonly muted;
	readonly volume;
	readonly grant;
	readonly delay;
	readonly catalog;
	readonly status;
	readonly location;
	readonly located;
	readonly chat;
	readonly user;
	readonly video;
	readonly audio;
	readonly #signals = new Effect();
	readonly #current: Signal<Member>;
	readonly #preserveMoves;

	constructor({ member, connection, visible, muted, volume }: WatchBroadcastProps) {
		this.name = member.path;
		this.connection = connection;
		this.#current = new Signal(member);
		this.muted = muted;
		this.volume = volume;
		this.grant = this.#follow(({ player }) => player.out.grant);
		const delay = this.#follow(({ player }) => player.sync.out.delay);
		this.delay = new Derived([delay], (value) => value ?? Duration.ZERO);
		this.catalog = this.#follow(({ player }) => player.broadcast.out.catalog);
		this.status = this.#follow(({ player }) => player.broadcast.out.status);
		this.user = {
			name: this.#follow(({ user }) => user.name),
			avatar: this.#follow(({ user }) => user.avatar),
			color: this.#follow(({ user }) => user.color),
		};

		// Hang paints into one WebGL canvas, so no individual player has a canvas to observe.
		this.#signals.watch(visible, (shown) => member.visible.set(shown ? "always" : "never"));
		this.#signals.run((effect) => member.muted.set(!effect.get(Settings.audio.enabled) || effect.get(muted)));
		this.#signals.run((effect) => member.volume.set(effect.get(Settings.audio.volume) * effect.get(volume)));
		member.pan.set(0);

		const out = { catalog: this.catalog, active: this.#follow(({ player }) => player.broadcast.out.active) };
		const extras = consumeExtras({ out }, new Derived([connection.transport], datagrams), this.status);
		this.#preserveMoves = extras.preserveMoves;
		this.#signals.cleanup(() => extras.close());
		this.location = extras.location;
		this.located = extras.located;
		this.chat = extras.chat;

		const frames = new Signal(member.player.video.frames);
		this.#signals.run((effect) => {
			const current = effect.get(this.#current);
			// The original controls belong to the tile. Keep driving the replacement from them.
			if (current !== member) {
				effect.proxy(current.visible, member.visible);
				effect.proxy(current.target, member.target);
				effect.proxy(current.pan, member.pan);
				effect.proxy(current.muted, member.muted);
				effect.proxy(current.volume, member.volume);
			}

			// Resubscribe when the decoder drops its picture to release the held frame and show the avatar.
			const { video } = current.player;
			frames.set(video.frames);
			const showing = effect.computed((effect) => effect.get(video.out.timestamp) !== undefined);
			effect.run((effect) => {
				if (effect.get(showing)) effect.cleanup(() => frames.set(video.frames, true));
			});
		});

		const catalog = this.#follow(({ player }) => player.video.source.out.catalog);
		this.video = {
			frame: Watch.latestFrame(this.#signals, frames),
			display: this.#follow(({ player }) => player.video.out.display),
			catalog,
			available: this.#follow(({ player }) => player.video.source.out.available),
			target: member.target,
			active: this.#follow(({ player }) => player.video.source.out.track),
			error: this.#follow(({ player }) => player.video.out.error),
			unsupported: this.#follow(({ player }) => player.video.source.out.error),
			stalled: this.#follow(({ player }) => player.video.out.stalled),
			stats: this.#follow(({ player }) => player.video.out.stats),
			flip: new Derived([catalog], (value) => value?.flip ?? false),
		};
		this.audio = {
			pan: member.pan,
			root: this.#follow(({ player }) => player.audio.out.root),
			catalog: this.#follow(({ player }) => player.audio.source.out.catalog),
			available: this.#follow(({ player }) => player.audio.source.out.available),
			active: this.#follow(({ player }) => player.audio.source.out.track),
			error: this.#follow(({ player }) => player.audio.out.error),
			unsupported: this.#follow(({ player }) => player.audio.source.out.error),
			stats: this.#follow(({ player }) => player.audio.out.stats),
			jitter: this.#follow(({ player }) => player.audio.out.jitter),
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

	/** The member currently playing this tile. */
	get member() {
		return this.#current.peek();
	}

	// Tile consumers keep their subscriptions when the member and its player change.
	#follow<T>(pick: (member: Member) => Getter<T> | undefined): Getter<T | undefined> {
		return this.#signals.computed((effect) => {
			const current = pick(effect.get(this.#current));
			return current && effect.get(current);
		});
	}

	/** Replace a failed player through its owning member, keeping the same origin and viewer budget. */
	retry() {
		if (this.#signals.abort.aborted) return;
		this.#preserveMoves();
		const previous = this.member;
		previous.close();
		this.#current.set(new Member({ kind: previous.kind, path: previous.path, ...previous.in }));
	}

	/** What was received and played of each rendition so far, by catalog ID. */
	feedback() {
		return this.#signals.abort.aborted ? {} : this.member.player.feedback();
	}

	close() {
		this.#signals.close();
		this.member.close();
	}
}

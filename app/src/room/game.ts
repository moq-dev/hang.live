import * as Clock from "@moq/clock";
import type * as Catalog from "@moq/hang/catalog";
import * as Json from "@moq/json";
import * as Moq from "@moq/net";
import { Effect, type Getter, Signal } from "@moq/signals";
import * as Watch from "@moq/watch";
import Settings from "../settings";
import { chatFields, locationFields } from "./metadata";

/** MoQ Boy's public demo, which anyone may watch and play without a token (https://moq.dev/boy). */
export const DEMO = "https://cdn.moq.dev/demo";

// One fixed game: a colorful puzzle that answers every arrow press and has no game over to land on. Anonymous
// visitors may publish only beneath `viewer/`, so nobody else can put a picture at this path.
const GAME = "big2small.hang";

// The demo relay drops about every other two-second group of a live track over moq-lite-07, freezing the picture for
// as long, and none over this version, which https://moq.dev/boy uses too.
const VERSIONS = ["moq-lite-06"];

// The size the tile asks for, in CSS pixels: three times the Game Boy's own 160x144 screen.
const DISPLAY = { width: 480, height: 432 };

// How far playback trails live. The automatic delay has begun some visits over half a second behind while it settled,
// which a call can hide and a game can't.
const DELAY = Clock.Duration.millis(50);

// With no frame for this long the game has stopped, so its tile leaves instead of showing a frozen picture.
const STALL = Clock.Duration.secs(5);

/** A Game Boy button, as the emulator names it. */
export type Button = "up" | "down" | "left" | "right" | "a" | "b" | "start" | "select";

/** How the visitor is playing: with a keyboard, or with buttons drawn on a touch screen. */
export type Input = "keys" | "touch";

/** What the game reads from the room. */
interface GameProps {
	/** The relay the emulator publishes to. */
	relay: string;
	/** Download video while true. */
	video: Getter<boolean>;
	/** Whether the room's own sound is on. */
	audio: Getter<boolean>;
}

/**
 * A live MoQ Boy game shown as a tile while a visitor is alone and asked for it. It holds its own connection to the public demo
 * from construction until `close`.
 */
export class Game {
	readonly role = "game" as const;
	readonly name = Moq.Path.from("boy", GAME);

	readonly #connection: Moq.Connection;
	readonly #player: Watch.Player;
	readonly #live = new Signal(false);
	readonly #held = new Set<Button>();
	// The held buttons, set anew on every change.
	readonly #buttons = new Signal<readonly Button[]>([]);
	readonly #signals = new Effect();

	/** Why the demo relay couldn't be reached, until {@link retry}. A connection lost later redials by itself. */
	readonly error: Getter<Error | undefined>;
	/** Whether the game is showing recent frames. It turns off when the demo goes away. */
	readonly live: Getter<boolean> = this.#live;
	/** How the visitor is playing, or undefined while they only watch. Buttons are sent only while set. */
	readonly input = new Signal<Input | undefined>(undefined);
	/** Whether the visitor turned the game's sound on; it starts muted. */
	readonly sound = new Signal(false);

	// The rest is what every tile provides. A game has no owner, so it has no name, chat, or placement of its own.
	readonly location = locationFields();
	readonly located: Getter<boolean> = new Signal(false);
	readonly chat = chatFields();
	readonly user = {
		name: new Signal<string | undefined>(undefined),
		avatar: new Signal<string | undefined>(undefined),
	};
	readonly video: {
		frame: Getter<VideoFrame | undefined>;
		display: Getter<{ width: number; height: number } | undefined>;
		flip: Getter<boolean>;
		catalog: Getter<Catalog.Video | undefined>;
		active: Getter<string | undefined>;
		error: Getter<Error | undefined>;
		stats: Getter<Watch.Video.Stats | undefined>;
	};
	readonly audio: {
		pan: Signal<number>;
		root: Getter<AudioNode | undefined>;
		catalog: Getter<Catalog.Audio | undefined>;
		active: Getter<string | undefined>;
		error: Getter<Error | undefined>;
		stats: Getter<Watch.Audio.Stats | undefined>;
		jitter: Watch.Audio.Decoder["out"]["jitter"];
	};
	/** How far playback trails the live edge. */
	readonly delay: Getter<Clock.Duration>;
	/** The broadcast's catalog, whose `sync.clock` maps media timestamps to the publisher's wall clock. */
	readonly catalog: Getter<Catalog.Root | undefined>;

	constructor(props: GameProps) {
		this.#connection = new Moq.Connection({ url: new URL(props.relay), share: false, versions: VERSIONS });
		this.#signals.cleanup(() => this.#connection.close());
		this.error = this.#connection.error;

		const visible = new Signal<Watch.Video.Visible>("never");
		const muted = new Signal(true);
		const pan = new Signal(0);
		this.#signals.run((effect) => visible.set(effect.get(props.video) ? "always" : "never"));
		// A stalled game loses its tile until video returns. Keep the visitor's sound preference.
		this.#signals.run((effect) =>
			muted.set(!effect.get(this.live) || !effect.get(this.sound) || !effect.get(props.audio)),
		);
		this.#player = new Watch.Player({
			origin: this.#connection.origin,
			name: this.name,
			follow: true,
			delay: DELAY,
			video: { visible },
			audio: { muted, volume: Settings.audio.volume, pan },
		});
		this.#signals.cleanup(() => this.#player.close());

		this.video = {
			frame: Watch.latestFrame(this.#signals, this.#player.video.frames),
			display: new Signal(DISPLAY),
			flip: new Signal(false),
			catalog: this.#player.video.source.out.catalog,
			active: this.#player.video.source.out.track,
			error: this.#player.video.out.error,
			stats: this.#player.video.out.stats,
		};
		this.audio = {
			pan,
			root: this.#player.audio.out.root,
			catalog: this.#player.audio.source.out.catalog,
			active: this.#player.audio.source.out.track,
			error: this.#player.audio.out.error,
			stats: this.#player.audio.out.stats,
			jitter: this.#player.audio.out.jitter,
		};
		this.delay = this.#player.sync.out.delay;
		this.catalog = this.#player.broadcast.out.catalog;

		this.#signals.run((effect) => {
			// A hidden page downloads no frames, which says nothing about the game.
			if (!effect.get(props.video) || !effect.get(this.video.frame)) return;
			this.#live.set(true);
		});
		this.#signals.run((effect) => {
			if (!effect.get(props.video)) return;
			effect.get(this.video.frame);
			effect.timer(() => this.#live.set(false), STALL);
		});

		this.#signals.run(this.#runButtons.bind(this));
	}

	/** Dial the demo relay again after an {@link error}. */
	retry() {
		this.#connection.retry();
	}

	/** The game's own connection, for Inspect MoQ to read. */
	get connection(): Moq.Connection {
		return this.#connection;
	}

	/** What was received and played of each rendition so far, by catalog ID. */
	feedback() {
		return this.#player.feedback();
	}

	/** Hold `button` down until it is released or the visitor stops playing. */
	press(button: Button) {
		if (!this.input.peek() || this.#held.has(button)) return;
		// A press made while disconnected would land late and out of context.
		if (this.#connection.status.peek() !== "connected") return;
		this.#held.add(button);
		this.#buttons.set([...this.#held]);
	}

	/** Let go of `button`. */
	release(button: Button) {
		if (this.#held.delete(button)) this.#buttons.set([...this.#held]);
	}

	// Publish the held buttons for as long as the visitor plays, from before the first press: the emulator reads only
	// the latest state, so a tap that ended before it subscribed would be lost. Withdrawing releases them all.
	#runButtons(effect: Effect) {
		const origin = effect.get(this.#connection.origin);
		if (!origin || !effect.get(this.input) || effect.get(this.#connection.status) !== "connected") return;
		effect.cleanup(() => {
			this.#held.clear();
			this.#buttons.set([]);
		});

		// A fresh ID each time, so nothing links one visitor's sessions.
		const id = crypto.randomUUID().slice(0, 8);
		const route = origin.route(Moq.Path.from("viewer/boy", GAME, id));
		effect.cleanup(() => route.close());

		const track = route.broadcast.createTrack("command", { timescale: Moq.Time.Timescale.MILLI });
		if (!track) throw new Error("the command track already exists");
		const commands = new Json.Snapshot.Producer<{ type: "buttons"; buttons: readonly Button[] }>({ track });
		effect.cleanup(() => commands.finish());

		effect.run((effect) => {
			const buttons = effect.get(this.#buttons);
			if (effect.get(track.closed) !== undefined) return;
			commands.update({ type: "buttons", buttons }, Json.next(track, Moq.Time.Timestamp.now()));
		});
	}

	close() {
		this.#signals.close();
	}
}

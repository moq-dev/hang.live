import * as Clock from "@moq/clock";
import * as Moq from "@moq/net";
import * as Publish from "@moq/publish";
import { Metadata, Local as RoomLocal } from "@moq/room";
import { Effect, type Getter, Signal } from "@moq/signals";
import Settings from "../settings";
import { type ChatFields, chatFields, type LocationFields, locationFields, serveExtras } from "./metadata";

/** Where and as whom we publish. */
interface LocalProps {
	connection: Moq.Connection;
	identity?: Signal<Moq.Path.Valid> | Moq.Path.Valid;
}

/** The capture track behind a source, unless it carries media decoded elsewhere. */
function captured(source: Publish.Video.Source | Publish.Audio.Source | undefined): MediaStreamTrack | undefined {
	if (!source) return undefined;
	if ("track" in source) return source.track;
	return "muted" in source ? source : undefined;
}

/**
 * Local camera and screen, wrapping `@moq/room` Local and adding hang.live
 * location/chat catalog extras plus the spatial renderer's source shape.
 */
export class Local {
	readonly core: RoomLocal;
	readonly identity: Signal<Moq.Path.Valid>;

	readonly camera: HangLocalSource;
	readonly share: HangLocalSource;

	/** Whether the OS or hardware, such as a privacy shutter, withholds the live camera's picture. */
	readonly cameraMuted: Getter<boolean>;
	/** Whether the OS or hardware, such as a headset's button, withholds the live microphone's sound. */
	readonly microphoneMuted: Getter<boolean>;

	#signals = new Effect();

	constructor(props: LocalProps) {
		this.identity = Signal.from(props.identity ?? Moq.Path.from("pending"));

		this.core = new RoomLocal({
			origin: props.connection.origin,
			bandwidth: props.connection.allocator,
			identity: this.identity,
			enabled: true,
			camera: { enabled: Settings.camera.enabled },
			microphone: { enabled: Settings.microphone.enabled },
			user: {
				name: Settings.account.name,
				avatar: Settings.account.avatar,
			},
		});
		this.#signals.cleanup(() => this.core.close());
		this.#signals.run((effect) => {
			this.webcam.device.preferred.set(effect.get(Settings.camera.device));
		});
		this.#signals.run((effect) => {
			// Pin the resolved OS default for the mic so capture matches the user's default input.
			// An explicit choice still wins unless it is unplugged, staying saved so replugging it brings it back.
			// An unresolvable default stays browser-managed.
			const { available, default: fallback } = this.microphone.device.out;
			const saved = effect.get(Settings.microphone.device);
			const unplugged = effect.get(available)?.every((device) => device.deviceId !== saved);
			this.microphone.device.preferred.set(saved && !unplugged ? saved : effect.get(fallback));
		});
		this.#signals.run((effect) => {
			this.core.microphone.volume.set(effect.get(Settings.microphone.gain));
		});

		this.cameraMuted = this.#muted((effect) => effect.get(this.webcam.out.source)?.video);
		this.microphoneMuted = this.#muted((effect) => effect.get(this.microphone.out.source)?.audio);

		this.camera = new HangLocalSource({
			connection: props.connection,
			broadcast: this.core.camera.broadcast,
			frame: Publish.latestFrame(this.#signals, this.core.camera.capture.out.frames),
			display: this.core.camera.capture.out.display,
			audioRoot: this.core.microphone.root,
			videoSource: this.webcam.out.source,
			audioSource: this.microphone.out.source,
			user: this.core.user,
			flip: true,
			enabled: this.core.enabled,
		});
		this.#signals.cleanup(() => this.camera.close());

		const shareUser = {
			...this.core.user,
			name: this.#signals.computed((effect) => {
				const name = effect.get(this.core.user.name);
				return name && `${name.endsWith("s") ? `${name}'` : `${name}'s`} Screen (screen)`;
			}),
		};
		// `@moq/room` names the user only on the camera, and viewers label each tile from its own broadcast.
		const shareMetadata = Metadata.serve(this.core.screen.broadcast, {
			user: shareUser,
			preview: this.core.out.preview,
		});
		this.#signals.cleanup(() => shareMetadata.close());
		this.share = new HangLocalSource({
			connection: props.connection,
			broadcast: this.core.screen.broadcast,
			frame: Publish.latestFrame(this.#signals, this.core.screen.capture.out.frames),
			display: this.core.screen.capture.out.display,
			audioRoot: this.core.screen.audio.root,
			videoSource: this.#signals.computed((effect) => effect.get(this.screen.out.source)?.video),
			audioSource: this.#signals.computed((effect) => effect.get(this.screen.out.source)?.audio),
			user: shareUser,
			flip: false,
			enabled: this.core.screen.enabled,
		});
		this.#signals.cleanup(() => this.share.close());

		this.camera.signals.run((effect) => {
			const message = effect.get(this.camera.chat.message.latest);
			this.core.chatting.set(!!message);
			if (!message) return;
			effect.timer(() => {
				this.camera.chat.message.latest.set("");
			}, Clock.Duration.millis(10000));
		});
	}

	get webcam() {
		return this.core.camera.source;
	}

	get microphone() {
		return this.core.microphone.source;
	}

	get screen() {
		return this.core.screen.source;
	}

	// Whether the track behind a source is muted from outside the page, and false without one.
	#muted(source: (effect: Effect) => Publish.Video.Source | Publish.Audio.Source | undefined): Getter<boolean> {
		const muted = new Signal(false);
		this.#signals.run((effect) => {
			const track = captured(source(effect));
			if (!track) return;
			const update = () => muted.set(track.muted);
			effect.event(track, "mute", update);
			effect.event(track, "unmute", update);
			effect.set(muted, track.muted, false);
		});
		return muted;
	}

	close() {
		this.#signals.close();
	}
}

/** What a local camera or screen source reads its media and user details from. */
interface HangLocalSourceProps {
	connection: Moq.Connection;
	broadcast: Publish.Broadcast;
	frame: Getter<VideoFrame | undefined>;
	display: Getter<{ width: number; height: number } | undefined>;
	audioRoot: Getter<AudioNode | undefined>;
	videoSource: Getter<unknown>;
	audioSource: Getter<unknown>;
	user: {
		name: Getter<string | undefined>;
		avatar: Getter<string | undefined>;
	};
	flip: boolean;
	enabled: Getter<boolean>;
}

/** Publish-side source the spatial renderer reads: room Local plus location/chat. */
export class HangLocalSource {
	readonly role = "publish" as const;
	readonly connection: Moq.Connection;
	readonly broadcast: Publish.Broadcast;
	readonly location: LocationFields;
	readonly chat: ChatFields;
	readonly user: HangLocalSourceProps["user"];
	readonly video: {
		frame: Getter<VideoFrame | undefined>;
		display: Getter<{ width: number; height: number } | undefined>;
		flip: Getter<boolean>;
		source: Getter<unknown>;
	};
	readonly audio: {
		root: Getter<AudioNode | undefined>;
		source: Getter<unknown>;
		/** How loud we are, from 0 to 1, which our tile measures for as long as one shows this source. */
		level: Signal<number>;
	};
	readonly enabled: Getter<boolean>;
	readonly signals = new Effect();

	constructor(props: HangLocalSourceProps) {
		this.connection = props.connection;
		this.broadcast = props.broadcast;
		this.enabled = props.enabled;
		this.location = locationFields();
		this.chat = chatFields();
		this.user = props.user;

		this.video = {
			frame: props.frame,
			display: props.display,
			flip: new Signal(props.flip),
			source: props.videoSource,
		};
		this.audio = {
			root: props.audioRoot,
			source: props.audioSource,
			level: new Signal(0),
		};

		this.signals.run((effect) => {
			const movable = effect.get(Settings.draggable);
			this.location.window.movable.set(movable);
			// A fresh handle each time, so a move asked before a lock can't land after it.
			if (movable) this.location.window.handle.set(Math.random().toString(36).substring(2, 15));
		});

		serveExtras(this.broadcast, this.location, this.chat, this.signals);
	}

	get name(): Getter<Moq.Path.Valid> {
		return this.broadcast.in.name;
	}

	close() {
		this.signals.close();
	}
}

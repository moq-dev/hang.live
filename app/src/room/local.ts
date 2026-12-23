import * as Clock from "@moq/clock";
import * as Moq from "@moq/net";
import type * as Publish from "@moq/publish";
import { Local as RoomLocal } from "@moq/room";
import { Effect, type Getter, Signal } from "@moq/signals";
import Settings from "../settings";
import { type ChatFields, chatFields, type LocationFields, locationFields, serveExtras } from "./metadata";

/** Where and as whom we publish; an omitted name or avatar comes from the stored guest profile. */
interface LocalProps {
	connection?: Moq.Connection;
	identity?: Signal<Moq.Path.Valid> | Moq.Path.Valid;
	name?: Signal<string | undefined> | string;
	avatar?: Signal<string | undefined> | string;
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

	readonly name: Signal<string | undefined>;
	readonly avatar: Signal<string | undefined>;

	static join = new Signal<boolean>(false);

	#signals = new Effect();

	constructor(props?: LocalProps) {
		this.identity = Signal.from(props?.identity ?? Moq.Path.from("pending"));
		this.name = Signal.from(props?.name ?? Settings.account.name);
		this.avatar = Signal.from(props?.avatar ?? Settings.account.avatar);

		const connection = props?.connection ?? new Moq.Connection({ enabled: false });
		if (!props?.connection) this.#signals.cleanup(() => connection.close());

		this.core = new RoomLocal({
			origin: connection.origin,
			bandwidth: connection.allocator,
			identity: this.identity,
			enabled: Local.join,
			camera: { enabled: Settings.camera.enabled },
			microphone: { enabled: Settings.microphone.enabled },
			user: {
				name: this.name,
				avatar: this.avatar,
			},
		});
		this.#signals.cleanup(() => this.core.close());
		this.#signals.run((effect) => {
			this.webcam.device.preferred.set(effect.get(Settings.camera.device));
			// Pin the resolved OS default for the mic so capture matches the user's default input.
			// An explicit choice still wins, and an unresolvable default stays browser-managed.
			this.microphone.device.preferred.set(
				effect.get(Settings.microphone.device) ?? effect.get(this.microphone.device.out.default),
			);
		});
		this.#signals.run((effect) => {
			this.core.microphone.volume.set(effect.get(Settings.microphone.gain));
		});

		this.camera = new HangLocalSource({
			broadcast: this.core.camera.broadcast,
			frame: this.#frame(this.core.camera.capture),
			display: this.core.camera.capture.out.display,
			audioRoot: this.core.microphone.root,
			videoSource: this.webcam.out.source,
			audioSource: this.microphone.out.source,
			user: this.core.user,
			flip: true,
			enabled: this.core.enabled,
		});
		this.#signals.cleanup(() => this.camera.close());

		const shareName = new Signal<string | undefined>(undefined);
		this.share = new HangLocalSource({
			broadcast: this.core.screen.broadcast,
			frame: this.#frame(this.core.screen.capture),
			display: this.core.screen.capture.out.display,
			audioRoot: this.core.screen.audio.root,
			videoSource: this.#signals.computed((effect) => effect.get(this.screen.out.source)?.video),
			audioSource: this.#signals.computed((effect) => effect.get(this.screen.out.source)?.audio),
			user: {
				id: this.core.user.id,
				name: shareName,
				avatar: this.core.user.avatar,
				color: this.core.user.color,
			},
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

		this.#signals.run((effect) => {
			const name = effect.get(Settings.account.name);
			if (!name) return;
			shareName.set(`${name.endsWith("s") ? `${name}' Screen` : `${name}'s Screen`} (screen)`);
		});
	}

	// Keep one owned frame for the spatial renderer, following MoQ's preview pump.
	#frame(capture: Publish.Video.Capture): Getter<VideoFrame | undefined> {
		const latest = new Signal<VideoFrame | undefined>(undefined);
		this.#signals.run((effect) => {
			const frames = effect.get(capture.out.frames);
			if (!frames) return;

			const reader = frames.subscribe(effect, 1).getReader();
			effect.cleanup(() => reader.cancel().catch(() => {}));
			effect.cleanup(() => {
				latest.update((previous) => {
					previous?.close();
					return undefined;
				});
			});
			effect.spawn(async () => {
				for (;;) {
					const { value: frame } = await reader.read();
					if (!frame) break;
					if (effect.abort.aborted) {
						frame.close();
						break;
					}
					latest.update((previous) => {
						previous?.close();
						return frame;
					});
				}
			});
		});
		return latest;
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

	close() {
		this.#signals.close();
	}
}

/** What a local camera or screen source reads its media and user details from. */
interface HangLocalSourceProps {
	broadcast: Publish.Broadcast;
	frame: Getter<VideoFrame | undefined>;
	display: Getter<{ width: number; height: number } | undefined>;
	audioRoot: Getter<AudioNode | undefined>;
	videoSource: Getter<unknown>;
	audioSource: Getter<unknown>;
	user: {
		id: Getter<string | undefined>;
		name: Signal<string | undefined>;
		avatar: Getter<string | undefined>;
		color: Getter<string | undefined>;
	};
	flip: boolean;
	enabled: Getter<boolean>;
}

/** Publish-side source the spatial renderer reads: room Local plus location/chat. */
export class HangLocalSource {
	readonly role = "publish" as const;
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
	};
	readonly enabled: Getter<boolean>;
	readonly signals = new Effect();

	constructor(props: HangLocalSourceProps) {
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

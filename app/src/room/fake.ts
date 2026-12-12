import * as Clock from "@moq/clock";
import * as Moq from "@moq/net";
import { Effect, Signal } from "@moq/signals";
import type { Canvas } from "./canvas";
import type { Position, User } from "./metadata";
import { Presence } from "./presence";
import { Sound } from "./sound";
import { Space } from "./space";

// Where a demo tile starts and who it claims to be.
export type FakeBroadcastProps = {
	position?: Position;
	user?: User;
};

// A demo tile for the landing page, showing images and clips it is handed instead of a broadcast from the relay.
export class FakeBroadcast {
	readonly role = "fake" as const;
	sound: Sound;

	location = {
		window: {
			position: new Signal<Position | undefined>(undefined),
			handle: new Signal<string | undefined>(undefined),
		},
	};

	chat = {
		message: {
			latest: new Signal<string | undefined>(undefined),
		},
		typing: {
			active: new Signal<boolean | undefined>(undefined),
		},
	};

	user = {
		id: new Signal<string | undefined>(undefined),
		name: new Signal<string | undefined>(undefined),
		avatar: new Signal<string | undefined>(undefined),
		color: new Signal<string | undefined>(undefined),
	};

	audio = {
		root: new Signal<AudioNode | undefined>(undefined),
	};

	video = {
		frame: new Signal<VideoFrame | undefined>(undefined),
		display: new Signal<{ width: number; height: number } | undefined>(undefined),
		flip: new Signal<boolean>(false),
	};

	signals = new Effect();

	constructor(sound: Sound, props?: FakeBroadcastProps) {
		this.sound = sound;

		this.user.id.set(props?.user?.id);
		this.user.name.set(props?.user?.name);
		this.user.avatar.set(props?.user?.avatar);
		this.user.color.set(props?.user?.color);

		this.location.window.position.set(props?.position);
		this.location.window.handle.set(Math.random().toString(36).substring(2, 15));

		this.signals.run((effect) => {
			const message = effect.get(this.chat.message.latest);
			if (!message) return;

			effect.timer(() => this.chat.message.latest.set(undefined), Clock.Duration.millis(10000));
		});

		// A helper to automatically unset the typing indicator when the message is sent.
		this.signals.run((effect) => {
			const message = effect.get(this.chat.message.latest);
			if (message) this.chat.typing.active.set(false);
		});
	}

	// Plays a video file.
	play(src: URL) {
		const video = document.createElement("video");
		video.crossOrigin = "anonymous";
		video.src = src.toString();
		video.muted = this.sound.enabled.peek();
		video.playsInline = true;
		video.autoplay = true;
		//video.load();

		const onFrame = () => {
			this.video.frame.update((prev) => {
				prev?.close();
				return new VideoFrame(video);
			});
			video.requestVideoFrameCallback(onFrame);
		};

		video.requestVideoFrameCallback(onFrame);

		video.onloadedmetadata = () => {
			this.video.display.set({
				width: video.videoWidth,
				height: video.videoHeight,
			});
		};

		// TODO Ideally we visualize the audio even when muted, but not suspended.
		// But I can't figure out why it works for memes but not here.
		this.sound.enabled.watch((enabled) => {
			video.muted = !enabled;
		});

		const node = this.sound.media(video);
		this.audio.root.set(node);

		// Called after the media element is connected to the audio context.
		video.play();

		video.onpause = () => {
			this.video.frame.update((prev) => {
				prev?.close();
				return undefined;
			});

			this.audio.root.update((prev) => {
				prev?.disconnect();
				return undefined;
			});

			this.video.display.set(undefined);
		};
	}

	// "plays" an image file.
	show(src: URL) {
		const image = new Image();
		image.src = src.toString();
		image.onload = () => {
			this.video.frame.update((prev) => {
				prev?.close();
				return new VideoFrame(image, { timestamp: 0 });
			});

			this.video.display.set({
				width: image.width,
				height: image.height,
			});
		};
	}

	unshow() {
		this.video.frame.update((prev) => {
			prev?.close();
			return undefined;
		});

		this.video.display.set(undefined);
	}

	close() {
		this.signals.close();
	}
}

// The landing page's demo room, filled with fake tiles.
export class FakeRoom {
	space: Space;
	sound: Sound;
	// Announces the demo's characters, each its own participant.
	#presence: Presence;

	constructor(canvas: Canvas) {
		this.sound = new Sound(); // muted by default
		this.space = new Space(canvas, this.sound);
		this.#presence = new Presence(this.sound.tts);
	}

	create(props?: FakeBroadcastProps): FakeBroadcast {
		return new FakeBroadcast(this.sound, props);
	}

	add(path: string, broadcast: FakeBroadcast) {
		this.space.add(path, broadcast);
		const valid = Moq.Path.from(path);
		this.#presence.add(valid, { identity: valid, kind: "camera" }, broadcast.user.name);
	}

	remove(path: string) {
		const valid = Moq.Path.from(path);
		this.#presence.remove(valid, { identity: valid, kind: "camera" });
		void this.space.remove(path).then((source) => source?.close());
	}

	close() {
		this.#presence.clear();
		this.space.close();
	}
}

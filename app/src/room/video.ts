import { type Effect, Signal } from "@moq/signals";
import { randomAvatar } from "../random";
import Settings from "../settings";
import type { Broadcast } from "./broadcast";
import { fade, timestamp } from "./canvas";
import { wallDelta } from "./diagnostics";
import { Vector } from "./geometry";
import type { GLContext } from "./gl/context";
import * as Sanitize from "./sanitize";

/** One tile's textures on a live GL context. */
export class Textures {
	gl: WebGL2RenderingContext;
	/** The latest video frame. */
	frame: WebGLTexture;
	/** The avatar shown without video. */
	avatar: WebGLTexture;

	constructor(context: GLContext, pixelated = false) {
		const gl = context.gl;
		this.gl = gl;
		this.frame = gl.createTexture();
		this.avatar = gl.createTexture();

		// Start each as a transparent pixel so it is renderable before its first upload.
		const empty = new Uint8Array([0, 0, 0, 0]);
		for (const texture of [this.frame, this.avatar]) {
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, empty);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, pixelated ? gl.NEAREST : gl.LINEAR);
		}
		gl.bindTexture(gl.TEXTURE_2D, null);
	}

	/** Replace a texture's contents with `source`. */
	upload(texture: WebGLTexture, source: TexImageSource) {
		const gl = this.gl;
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
		gl.bindTexture(gl.TEXTURE_2D, null);
	}

	close() {
		this.gl.deleteTexture(this.frame);
		this.gl.deleteTexture(this.avatar);
	}
}

/** A tile's video: the latest frame, or the avatar without one. */
export class Video {
	broadcast: Broadcast;

	// The avatar URL last shown, kept while the user details are missing.
	#avatar?: string;
	// Keep the last good image ready to upload if the context is restored during a replacement.
	#avatarImage = new Signal<HTMLImageElement | undefined>(undefined);

	// The size of the avatar in pixels.
	avatarSize = new Signal<Vector | undefined>(undefined);

	// The desired size of the video in pixels.
	targetSize = new Signal<Vector>(Vector.create(128, 128));

	// Time-based transition tracking (in milliseconds)
	#frameTransition: DOMHighResTimeStamp = 0;
	frameActive: boolean = false;

	// Computed opacity values (calculated once per frame instead of per pixel)
	frameOpacity: number = 0;

	/**
	 * How old the frame on screen was when uploaded, in milliseconds by its publisher's wall clock, which is only as
	 * right as both clocks. Measured per frame, since a slow screen share's frame ages on screen between uploads.
	 */
	wallDeltaMs?: number;
	// The timestamp of the frame that measured, since a restored GL context uploads it again.
	#measured?: number;

	/** This tile's textures on the live GL context, unset while it is lost. */
	textures = new Signal<Textures | undefined>(undefined);

	// Render avatars at this size
	#renderSize = new Signal<number>(128);

	constructor(broadcast: Broadcast) {
		this.broadcast = broadcast;

		// Set up texture upload effects
		this.broadcast.signals.run(this.#runTextures.bind(this));
		this.broadcast.signals.run(this.#runFrame.bind(this));
		// A game is nobody, so it stays black until its first frame.
		if (broadcast.source.role !== "game") {
			this.broadcast.signals.run(this.#runAvatar.bind(this));
			this.broadcast.signals.run(this.#uploadAvatar.bind(this));
		}
		this.broadcast.signals.run(this.#runTargetSize.bind(this));

		this.broadcast.signals.run(this.#runRenderSize.bind(this));
	}

	// Each new context needs its own textures, which the upload effects then fill again.
	#runTextures(effect: Effect) {
		const context = effect.get(this.broadcast.canvas.context);
		if (!context) return;

		const textures = new Textures(context, this.broadcast.source.role === "game");
		effect.cleanup(() => textures.close());
		effect.set(this.textures, textures);
	}

	#runAvatar(effect: Effect) {
		// The peer chose this URL, so load it only from our own origin; anywhere else would learn our IP.
		const safe = Sanitize.peerAvatar(effect.get(this.broadcast.source.user.avatar));
		const saved = this.#avatar;
		// Missing user details don't invalidate an image we already have.
		if (!safe && saved) return;

		const first = new URL(safe || randomAvatar(), location.href);
		// The requested URL is already backed by a loaded image. Keep it through a repeated
		// catalog update instead of turning a transient refetch failure into a new avatar.
		if (first.href === saved) return;
		const load = (url: URL, failed?: () => void) => {
			const image = new Image();
			// An SVG may have no intrinsic size, so give it the largest size we render at.
			if (url.pathname.endsWith(".svg")) {
				image.width = 512;
				image.height = 512;
			}

			effect.event(image, "load", () => {
				this.#avatar = url.href;
				this.#avatarImage.set(image);
				this.avatarSize.set(
					Vector.create(image.naturalWidth || image.width, image.naturalHeight || image.height),
				);
			});
			if (failed) effect.event(image, "error", failed, { once: true });
			image.src = url.href;
		};

		// Try the previous URL once, then one distinct bundled image, even if the random pick would repeat.
		const previous = saved ? new URL(saved) : undefined;
		const bundled = () => load(new URL(randomAvatar(first.pathname, previous?.pathname), location.href));
		load(first, previous ? () => load(previous, bundled) : bundled);
	}

	#uploadAvatar(effect: Effect) {
		const image = effect.get(this.#avatarImage);
		const textures = effect.get(this.textures);
		if (!image || !textures) return;

		const size = effect.get(this.#renderSize);
		const canvas = document.createElement("canvas");
		canvas.width = size;
		canvas.height = size;
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("Failed to get context");
		ctx.drawImage(image, 0, 0, size, size);
		textures.upload(textures.avatar, canvas);
	}

	#runTargetSize(effect: Effect) {
		const display = effect.get(this.broadcast.source.video.display);
		if (display) {
			this.targetSize.set(Vector.create(display.width, display.height));
			return;
		}

		const avatar = effect.get(this.avatarSize);
		if (avatar) {
			// Scale the avatar to match a 256x256 target area, preserving its aspect ratio.
			const ratio = Math.sqrt(avatar.x * avatar.y) / 256;
			this.targetSize.set(avatar.div(ratio));
			return;
		}

		this.targetSize.set(Vector.create(128, 128));
	}

	#runFrame(effect: Effect) {
		const frame = effect.get(this.broadcast.source.video.frame);
		if (!frame) {
			this.wallDeltaMs = undefined;
			this.#measured = undefined;
		}
		// With no avatar to fall back to, a game holds its last picture through a brief gap.
		if (!frame && this.broadcast.source.role === "game") return;

		if (!!frame !== this.frameActive) {
			this.#frameTransition = timestamp();
			this.frameActive = !!frame;
		}

		const textures = effect.get(this.textures);
		if (!frame || !textures) return;
		textures.upload(textures.frame, frame);
		this.#measure(frame.timestamp);
	}

	#measure(timestamp: number) {
		const source = this.broadcast.source;
		if (source.role === "publish" || timestamp === this.#measured) return;
		this.#measured = timestamp;
		const clock = source.catalog.peek()?.sync?.clock;
		this.wallDeltaMs = clock && wallDelta(clock, timestamp);
	}

	#runRenderSize(effect: Effect) {
		const scale = effect.get(Settings.render.scale);
		const target = effect.get(this.broadcast.bounds).size;
		const size = Math.sqrt(target.x * target.y) * scale;
		// Increase to the nearest power of 2
		const power = Math.ceil(Math.log2(size));
		this.#renderSize.set(Math.min(2 ** power, 512 * scale));
	}

	// Update opacity values based on current time (called once per frame)
	tick(now: DOMHighResTimeStamp) {
		this.frameOpacity = fade(this.frameActive, this.#frameTransition, now);
	}
}

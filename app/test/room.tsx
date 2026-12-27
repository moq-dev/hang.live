import * as Moq from "@moq/net";
import { Effect } from "@moq/signals";
import { render as mount } from "@solidjs/web";
import { Controls } from "../src/controls";
import { Room } from "../src/room";
import { Canvas } from "../src/room/canvas";
import { BroadcastRenderer } from "../src/room/gl/broadcast";
import { Local } from "../src/room/local";
import { Textures } from "../src/room/video";
import Settings from "../src/settings";

const params = new URLSearchParams(location.search);
const element = document.querySelector("canvas");
if (!element) throw new Error("Missing canvas");

// The newest camera timestamp this page's encoders were handed, in microseconds like decoded frames.
let encoded = 0;
const encode = VideoEncoder.prototype.encode;
VideoEncoder.prototype.encode = function (this: VideoEncoder, frame: VideoFrame, options?: VideoEncoderEncodeOptions) {
	encoded = Math.max(encoded, frame.timestamp);
	encode.call(this, frame, options);
};
// Every VideoFrame this page's code owns and has not closed, whichever way it got it, with the stack that created
// it and then each that read it from a stream, so a leak names its owner. Held strongly, so a leaked frame stays
// counted instead of being released by garbage collection.
const open = new Map<VideoFrame, string>();
const own = <T,>(value: T): T => {
	if (value instanceof VideoFrame) {
		const { stack } = new Error(open.has(value) ? "then read" : "created");
		open.set(value, [open.get(value), stack].filter(Boolean).join("\n"));
	}
	return value;
};
const closeFrame = VideoFrame.prototype.close;
VideoFrame.prototype.close = function (this: VideoFrame) {
	open.delete(this);
	closeFrame.call(this);
};
const cloneFrame = VideoFrame.prototype.clone;
VideoFrame.prototype.clone = function (this: VideoFrame) {
	return own(cloneFrame.call(this));
};
window.VideoFrame = new Proxy(VideoFrame, {
	construct: (target, args, newTarget) => own(Reflect.construct(target, args, newTarget)),
});
// How this page's decoders behave: as they should, refusing to start, or never finishing a picture.
type Decoding = "working" | "broken" | "frozen";
let decoding: Decoding = params.has("broken") ? "broken" : "working";
window.VideoDecoder = new Proxy(VideoDecoder, {
	construct: (target, [init]: [VideoDecoderInit], newTarget) => {
		if (decoding === "broken") throw new DOMException("no decoder left", "OperationError");
		const output = (frame: VideoFrame) => (decoding === "frozen" ? frame.close() : init.output(own(frame)));
		return Reflect.construct(target, [{ ...init, output }], newTarget);
	},
});
// Captured frames reach us only by reading a stream.
const read = ReadableStreamDefaultReader.prototype.read;
ReadableStreamDefaultReader.prototype.read = async function (this: ReadableStreamDefaultReader) {
	const result = await read.call(this);
	own(result.value);
	return result;
} as typeof read;
// Tracked per set of textures, since a restored context gives each tile new ones.
const ids = new WeakMap<Textures, number>();
let next = 0;
// The timestamp of the newest video frame uploaded to, and then drawn from, each set of textures.
const uploaded = new WeakMap<Textures, number>();
const drawn = new WeakMap<Textures, number>();
const errors: number[] = [];
// Uploads of a frame something had already closed.
let stale = 0;
const upload = Textures.prototype.upload;
Textures.prototype.upload = function (this: Textures, texture: WebGLTexture, source: TexImageSource) {
	if (texture === this.frame && source instanceof VideoFrame) {
		uploaded.set(this, source.timestamp);
		if (!open.has(source)) stale++;
	}
	upload.call(this, texture, source);
};
// Count GL draw calls, so a tile render that skips its draw does not pass.
let calls = 0;
const drawElements = WebGL2RenderingContext.prototype.drawElements;
WebGL2RenderingContext.prototype.drawElements = function (this: WebGL2RenderingContext, ...args) {
	calls++;
	drawElements.apply(this, args);
};
const render = BroadcastRenderer.prototype.render;
BroadcastRenderer.prototype.render = function (this: BroadcastRenderer, ...args: Parameters<typeof render>) {
	const before = calls;
	render.apply(this, args);
	const [broadcast] = args;
	const textures = broadcast.video.textures.peek();
	const timestamp = textures ? uploaded.get(textures) : undefined;
	if (textures && timestamp !== undefined && calls > before) drawn.set(textures, timestamp);
	// A frame can still draw between losing the context and its event, which only reports the loss.
	const gl = broadcast.canvas.context.peek()?.gl;
	if (!gl || gl.isContextLost()) return;
	const error = gl.getError();
	if (error !== gl.NO_ERROR) errors.push(error);
};

Settings.camera.enabled.set(true);
Settings.audio.enabled.set(false);
const connection = new Moq.Connection({
	url: new URL(params.get("relay") ?? ""),
	share: false,
	webtransport: params.has("websocket") ? { enabled: false } : undefined,
});
const canvas = new Canvas(element);
const gl = canvas.context.peek()?.gl;
// Kept from the start, since a lost context hands out no extensions.
const lose = gl?.getExtension("WEBGL_lose_context");
if (!lose) throw new Error("Missing WEBGL_lose_context");
const local = new Local({ connection, identity: Moq.Path.from(params.get("name") ?? "") });
const room = new Room({ connection, canvas, local, demo: params.get("demo") ?? undefined });
// What a stream of frames has delivered, timing its first in milliseconds from when we began reading.
type Delivery = { frames: number; first?: number; ended?: string };
// Count and close every frame of a stream until `effect` ends.
function deliveries(effect: Effect, stream: ReadableStream<VideoFrame>): Delivery {
	const delivery: Delivery = { frames: 0 };
	const start = performance.now();
	const reader = stream.getReader();
	effect.cleanup(() => void reader.cancel().catch(() => {}));
	effect.spawn(async () => {
		try {
			for (;;) {
				const { value, done } = await reader.read();
				if (done) break;
				value.close();
				delivery.frames++;
				delivery.first ??= performance.now() - start;
			}
			delivery.ended = "done";
		} catch (error) {
			delivery.ended = String(error);
		}
	});
	return delivery;
}
// What the publisher's capture hands out, which repeats the last frame while the camera is quiet.
const probes = new Effect();
let published: Delivery | undefined;
probes.run((effect) => {
	const frames = effect.get(local.core.camera.capture.out.frames);
	if (!frames) return;
	published = deliveries(effect, frames.subscribe(effect));
	effect.cleanup(() => {
		published = undefined;
	});
});
// TypeScript's DOM types leave this Chromium API out.
const { MediaStreamTrackProcessor: TrackProcessor } = window as unknown as {
	MediaStreamTrackProcessor: new (init: { track: MediaStreamTrack }) => { readable: ReadableStream<VideoFrame> };
};
// The live camera's own track, not a clone, which would hold the device open once the camera stops.
function cameraTrack(): MediaStreamTrack | undefined {
	const track = local.webcam.out.source.peek()?.video;
	return track instanceof MediaStreamTrack ? track : undefined;
}
// Everything between our camera's switch and the peers, in order, so a missing picture names the step that lost it.
function camera() {
	const { capture, broadcast, error } = local.core.camera;
	const state = local.webcam.out.state.peek();
	const track = cameraTrack();
	const renditions = [...(broadcast.out.renditions?.peek().values() ?? [])];
	return {
		state: state.kind,
		stateError: state.kind === "ended" ? String(state.reason === "error" ? state.error : state.reason) : undefined,
		track: track && { readyState: track.readyState, muted: track.muted, settings: track.getSettings() },
		published: published && { ...published },
		display: capture.out.display.peek(),
		error: error?.peek()?.message,
		// Whether the catalog offers each rendition, or undefined while it leaves one out.
		enabled: Object.fromEntries(
			renditions.flatMap((rendition) => {
				if (rendition.kind !== "video") return [];
				const config = rendition.config.peek();
				return [[rendition.name, config && config.enabled !== false]];
			}),
		),
	};
}
let disposeControls: (() => void) | undefined;
if (params.has("controls")) {
	await import("../index.css");
	const host = document.body.appendChild(document.createElement("div"));
	disposeControls = mount(() => <Controls name="test" room={room} local={local} canvas={canvas} />, host);
}

const harness = {
	lose() {
		lose.loseContext();
	},
	restore() {
		lose.restoreContext();
	},
	decoding(next: Decoding) {
		decoding = next;
	},
	camera(enabled: boolean) {
		Settings.camera.enabled.set(enabled);
	},
	share() {
		local.core.screen.enabled.set(true);
	},
	device(id: string) {
		Settings.camera.device.set(id);
	},
	motion() {
		const mine = room.space.lookup.get(local.camera.name.peek());
		const peer = room.space.ordered.peek().find((tile) => tile.source.role === "watch");
		const viewport = canvas.viewport.peek();
		return {
			websocket: connection.transport.peek() === "websocket",
			centered: viewport.x > 0 && mine?.bounds.peek().contains(viewport.div(2)),
			cursor: peer?.source.location.live.cursor.peek(),
			drag: peer?.source.location.live.window.peek(),
			target: peer?.position.peek(),
			snapshot: peer?.source.location.window.position.peek(),
		};
	},
	// Read the camera's track beside the publisher for a second, telling a camera that delivers nothing from a publisher
	// that drops what it delivers. Only for a picture already missing: turning a camera off mid-read can itself starve
	// the next one in Chromium before 160 (https://github.com/moq-dev/moq/issues/14628).
	async direct() {
		const track = cameraTrack();
		if (!track) return;
		const effect = new Effect();
		const delivery = deliveries(effect, new TrackProcessor({ track }).readable);
		await new Promise((resolve) => setTimeout(resolve, 1_000));
		const result = { ...delivery };
		effect.close();
		return result;
	},
	state() {
		return {
			open: [...open.values()],
			stale,
			// What our own camera tile shows, and the device behind it.
			local: {
				showing: !!local.camera.video.frame.peek(),
				device: local.webcam.device.out.active.peek(),
				camera: camera(),
			},
			devices: local.webcam.device.out.available.peek()?.map((device) => device.deviceId) ?? [],
			context: !!canvas.context.peek(),
			outage: canvas.outage.peek(),
			encoded,
			errors: [...errors],
			remotes: room.space.ordered
				.peek()
				.filter((broadcast) => broadcast.source.role === "watch")
				.map((broadcast) => {
					const textures = broadcast.video.textures.peek();
					// The held frame's timestamp, which moves on even while a lost context stops drawing.
					const frame = broadcast.source.video.frame.peek()?.timestamp;
					if (!textures) return { frame };
					if (!ids.has(textures)) ids.set(textures, ++next);
					return { frame, textures: ids.get(textures), drawn: drawn.get(textures) };
				}),
		};
	},
	close() {
		disposeControls?.();
		probes.close();
		room.close();
		local.close();
		canvas.close();
		connection.close();
	},
};
window.roomTest = harness;
declare global {
	interface Window {
		roomTest: typeof harness;
	}
}

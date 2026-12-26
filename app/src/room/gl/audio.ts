import type { Broadcast } from "../broadcast";
import audioFragSource from "./audio.frag";
import type { Camera } from "./camera";
import type { GLContext } from "./context";
import { TileShader } from "./shader";

// Draws the ring around a tile that pulses with its audio volume.
export class AudioRenderer {
	#tile: TileShader;
	#u_volume: WebGLUniformLocation;
	#u_border: WebGLUniformLocation;
	#u_color: WebGLUniformLocation;
	#u_time: WebGLUniformLocation;
	#u_finalAlpha: WebGLUniformLocation;

	constructor(context: GLContext) {
		this.#tile = new TileShader(context, audioFragSource);
		this.#u_volume = this.#tile.program.uniform("u_volume");
		this.#u_border = this.#tile.program.uniform("u_border");
		this.#u_color = this.#tile.program.uniform("u_color");
		this.#u_time = this.#tile.program.uniform("u_time");
		this.#u_finalAlpha = this.#tile.program.uniform("u_finalAlpha");
	}

	render(broadcast: Broadcast, camera: Camera, maxZ: number, now: DOMHighResTimeStamp) {
		const border = 12 * broadcast.zoom.peek();
		const volume = broadcast.audio.volume;

		// Expand bounds by 1.5x border to leave room for the ripple, behind all videos.
		this.#tile.begin(broadcast, camera, maxZ, {
			expand: border * 1.5,
			depthOffset: -0.02,
			opacity: Math.min(10 * volume, 1) * broadcast.opacity,
		});

		const gl = this.#tile.program.gl;
		gl.uniform1f(this.#u_time, now / 1000);
		gl.uniform1f(this.#u_volume, volume);
		gl.uniform1f(this.#u_border, border);
		gl.uniform1f(this.#u_finalAlpha, 0.3 + volume * 0.4);

		// Convert HSL (hue 180..300, s 0.8, l 0.45) to RGB once per tile instead of per pixel.
		const h = (180 + volume * 120) / 360;
		const s = 0.8;
		const l = 0.45;
		const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
		const p = 2 * l - q;
		gl.uniform3f(this.#u_color, hueToRgb(p, q, h + 1 / 3), hueToRgb(p, q, h), hueToRgb(p, q, h - 1 / 3));

		this.#tile.draw(broadcast);
	}

	close() {
		this.#tile.close();
	}
}

function hueToRgb(p: number, q: number, t: number): number {
	if (t < 0) t += 1;
	if (t > 1) t -= 1;
	if (t < 1 / 6) return p + (q - p) * 6 * t;
	if (t < 1 / 2) return q;
	if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
	return p;
}

import type { Broadcast } from "../broadcast";
import borderFragSource from "./border.frag";
import type { Camera } from "./camera";
import type { GLContext } from "./context";
import { TileShader } from "./shader";

// Draws a tile's border.
export class BorderRenderer {
	#tile: TileShader;

	constructor(context: GLContext) {
		this.#tile = new TileShader(context, borderFragSource);
	}

	render(broadcast: Broadcast, camera: Camera, maxZ: number) {
		// Expand bounds for the black border, behind both video and audio viz.
		this.#tile.begin(broadcast, camera, maxZ, {
			expand: 12 * broadcast.zoom.peek(),
			depthOffset: -0.04,
		});
		this.#tile.draw(broadcast);
	}

	close() {
		this.#tile.close();
	}
}

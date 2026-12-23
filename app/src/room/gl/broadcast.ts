import type { Broadcast } from "../broadcast";
import broadcastFragSource from "./broadcast.frag";
import type { Camera } from "./camera";
import type { GLContext } from "./context";
import { TileShader, type Uniform1f, type Uniform1i } from "./shader";

// Draws a tile's video or avatar.
export class BroadcastRenderer {
	#context: GLContext;
	#tile: TileShader;
	#u_frameOpacity: Uniform1f;
	#u_frameTexture: Uniform1i;
	#u_avatarTexture: Uniform1i;
	#u_avatarActive: Uniform1i;
	#u_flip: Uniform1i;

	constructor(context: GLContext) {
		this.#context = context;
		this.#tile = new TileShader(context, broadcastFragSource);
		this.#u_frameOpacity = this.#tile.program.createUniform1f("u_frameOpacity");
		this.#u_frameTexture = this.#tile.program.createUniform1i("u_frameTexture");
		this.#u_avatarTexture = this.#tile.program.createUniform1i("u_avatarTexture");
		this.#u_avatarActive = this.#tile.program.createUniform1i("u_avatarActive");
		this.#u_flip = this.#tile.program.createUniform1i("u_flip");
	}

	render(broadcast: Broadcast, camera: Camera, maxZ: number, modifiers?: { dragging?: boolean }) {
		const textures = broadcast.video.textures.peek();
		if (!textures) return;

		this.#tile.begin(broadcast, camera, maxZ, {
			opacity: modifiers?.dragging ? broadcast.opacity * 0.7 : broadcast.opacity,
		});

		this.#u_frameOpacity.set(broadcast.video.frameOpacity);
		this.#u_flip.set(broadcast.source.video.flip.peek() ? 1 : 0);

		const gl = this.#context.gl;
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, textures.frame);
		this.#u_frameTexture.set(0);

		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, textures.avatar);
		this.#u_avatarTexture.set(1);
		this.#u_avatarActive.set(broadcast.video.avatarSize.peek() ? 1 : 0);

		this.#tile.draw(broadcast);
	}

	close() {
		this.#tile.close();
	}
}

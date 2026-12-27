import { Effect } from "@moq/signals";
import type { Broadcast } from "./broadcast";

/** Smooth `previous` toward the RMS of `magnitudes`, each a sample's distance from silence in an analyser's bytes. */
function smooth(previous: number, magnitudes: ArrayLike<number>): number {
	let sum = 0;
	for (let i = 0; i < magnitudes.length; i++) sum += magnitudes[i] * magnitudes[i];
	return previous * 0.7 + (Math.sqrt(sum) / magnitudes.length) * 0.3;
}

/**
 * Drop only the edge from `source` to `node`, leaving other tiles' connections intact.
 * Capture teardown may have disconnected the source's outputs already, and disconnecting a missing edge throws.
 */
export function detach(source: AudioNode, node: AudioNode) {
	try {
		source.disconnect(node);
	} catch (err) {
		if (!(err instanceof DOMException && err.name === "InvalidAccessError")) throw err;
	}
}

/** A tile's volume ring, measured before the player's gain and pan. */
export class Audio {
	broadcast: Broadcast;

	#analyser?: AnalyserNode;
	#analyserBuffer = new Uint8Array(1024);

	// Public volume for visualization (0 to 1)
	volume = 0;

	#signals = new Effect();

	constructor(broadcast: Broadcast) {
		this.broadcast = broadcast;

		this.#signals.run((effect) => {
			const root = effect.get(this.broadcast.source.audio.root);
			if (!root) return;

			// We analyze the audio to get the volume before gain/pan.
			// getByteTimeDomainData reads the first buffer-length (1024) samples of the 2048-sample window.
			const analyser = new AnalyserNode(root.context, { fftSize: 2 * this.#analyserBuffer.length });
			this.#analyser = analyser;
			root.connect(analyser);

			effect.cleanup(() => {
				detach(root, analyser);
				this.#analyser = undefined;
				if (this.broadcast.source.role === "publish") this.broadcast.source.audio.level.set(0);
			});
		});
	}

	tick() {
		const buffer = this.#analyserBuffer;
		if (this.#analyser) {
			// Take the absolute value of the distance from 128 (silence)
			this.#analyser.getByteTimeDomainData(buffer);
			for (let i = 0; i < buffer.length; i++) buffer[i] = Math.abs(buffer[i] - 128);
		} else {
			// Without audio, the ring settles back to silence.
			buffer.fill(0);
		}

		this.volume = smooth(this.volume, buffer);
		if (this.#analyser && this.broadcast.source.role === "publish") {
			this.broadcast.source.audio.level.set(this.volume);
		}
	}

	close() {
		this.#signals.close();
	}
}

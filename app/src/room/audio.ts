import { Effect, type Getter, Signal } from "@moq/signals";
import Settings from "../settings";
import type { Broadcast } from "./broadcast";

const FADE_TIME = 0.2;

/**
 * Fade `param` linearly from its current value to `value`, cancelling any fade in progress.
 *
 * An exponential ramp cannot start or end at silence, so muting and unmuting use a linear one.
 */
function fade(param: AudioParam, value: number, context: BaseAudioContext) {
	const now = context.currentTime;
	param.cancelScheduledValues(now);
	param.setValueAtTime(param.value, now);
	param.linearRampToValueAtTime(value, now + FADE_TIME);
}

/** Ramp `panner` to `pan` for as long as `effect` runs. */
export function steer(effect: Effect, panner: StereoPannerNode, pan: number) {
	effect.cleanup(() => {
		const now = panner.context.currentTime;
		const current = panner.pan.value;
		panner.pan.cancelScheduledValues(now);
		panner.pan.setValueAtTime(current, now);
	});
	fade(panner.pan, Math.max(-1, Math.min(1, pan)), panner.context);
}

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

/** The gain a tile plays at: the room's volume scaled by the peer's, or silence while either is muted. */
export function effectiveGain(
	roomEnabled: boolean,
	roomVolume: number,
	peerMuted: boolean,
	peerVolume: number,
): number {
	return roomEnabled && !peerMuted ? roomVolume * peerVolume : 0;
}

/** A tile's audio, panned toward the tile, with the volume its ring draws. */
export class Audio {
	broadcast: Broadcast;
	pan = new Signal(0);

	#analyser?: AnalyserNode;
	#analyserBuffer = new Uint8Array(1024);

	#gain = new Signal<GainNode | undefined>(undefined);
	#panner = new Signal<StereoPannerNode | undefined>(undefined);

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

		this.#signals.run((effect) => {
			const panner = effect.get(this.#panner);
			if (panner) steer(effect, panner, effect.get(this.pan));
		});

		this.#signals.run((effect) => {
			const gain = effect.get(this.#gain);
			if (!gain) return;

			const level = this.#level((signal) => effect.get(signal));
			fade(gain.gain, level, gain.context);
		});

		// Don't output to the speakers if we're publishing the broadcast.
		if (this.broadcast.source.role !== "publish") {
			this.#signals.run(this.#runOutput.bind(this));
		}
	}

	// The gain to play at now, from signals read by `get`.
	#level(get: <T>(signal: Getter<T>) => T): number {
		const { enabled, volume } = Settings.audio;
		const source = this.broadcast.source;
		// Only remote tiles have a volume of their own; the game's tile has just its mute button.
		if (source.role !== "watch") return effectiveGain(get(enabled), get(volume), false, 1);
		return effectiveGain(get(enabled), get(volume), get(source.muted), get(source.volume));
	}

	#runOutput(effect: Effect) {
		const root = effect.get(this.broadcast.source.audio.root);
		if (!root) return;

		const gain = new GainNode(root.context, { gain: this.#level((signal) => signal.peek()) });
		effect.cleanup(() => gain.disconnect());

		this.#gain.set(gain);
		effect.cleanup(() => this.#gain.set(undefined));

		root.connect(gain);
		effect.cleanup(() => detach(root, gain));

		// The panner up-mixes mono to stereo, so mono microphones pan too.
		const audioPanner = new StereoPannerNode(root.context);
		effect.cleanup(() => audioPanner.disconnect());

		this.#panner.set(audioPanner);
		effect.cleanup(() => this.#panner.set(undefined));

		gain.connect(audioPanner);
		audioPanner.connect(root.context.destination);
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

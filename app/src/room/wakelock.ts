import { Effect, type Getter } from "@moq/signals";

/** Keeps the screen awake while `active` is true, when the browser supports Screen Wake Lock. */
export class WakeLock {
	readonly #signals: Effect;

	constructor(active: Getter<boolean | undefined>) {
		this.#signals = new Effect((effect) => {
			const wakeLock = navigator.wakeLock;
			if (!effect.get(active) || !wakeLock?.request) return;

			effect.spawn(async () => {
				let sentinel: WakeLockSentinel;
				try {
					sentinel = await wakeLock.request("screen");
				} catch (error) {
					// Power saving or document policy can deny the request even if the API is available.
					if (error instanceof DOMException) {
						if (error.name === "NotAllowedError" || error.name === "NotSupportedError") return;
					}
					throw error;
				}

				if (effect.abort.aborted) {
					void sentinel.release().catch(() => {});
					return;
				}
				// A spawn that finishes after hide or close runs its cleanup immediately.
				effect.cleanup(() => void sentinel.release().catch(() => {}));
			});
		});
	}

	close() {
		this.#signals.close();
	}
}

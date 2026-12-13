import type * as Moq from "@moq/net";
import { type Getter, Signal } from "@moq/signals";

/** Remote participants grouped by identity, so one person's camera and screen count once. */
export class Presence {
	/** How many remote participants are in the room. */
	readonly count: Getter<number>;

	readonly #count = new Signal(0);
	// Each identity's broadcast paths.
	readonly #participants = new Map<Moq.Path.Valid, Set<Moq.Path.Valid>>();

	constructor() {
		this.count = this.#count;
	}

	/** Track the broadcast at `path`, published by `identity`. */
	add(path: Moq.Path.Valid, identity: Moq.Path.Valid) {
		let paths = this.#participants.get(identity);
		if (!paths) {
			paths = new Set();
			this.#participants.set(identity, paths);
		}
		paths.add(path);
		this.#count.set(this.#participants.size);
	}

	/** Stop tracking the broadcast at `path`, dropping `identity` once it has none left. */
	remove(path: Moq.Path.Valid, identity: Moq.Path.Valid) {
		const paths = this.#participants.get(identity);
		if (!paths?.delete(path) || paths.size > 0) return;
		this.#participants.delete(identity);
		this.#count.set(this.#participants.size);
	}

	/** Forget everyone, as when we leave the room ourselves. */
	clear() {
		this.#participants.clear();
		this.#count.set(0);
	}
}

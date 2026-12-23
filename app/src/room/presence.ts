import type * as Moq from "@moq/net";
import { Effect, type Getter, Signal } from "@moq/signals";
import { fallbackName } from "./name";

// A remote broadcast: whose it is, and the user name it carries once its metadata arrives.
interface Remote {
	identity: Moq.Path.Valid;
	name: Getter<string | undefined>;
}

/** Remote participants grouped by identity, so one person's camera and screen count once. */
export class Presence {
	/** Each remote participant's latest name, by identity. */
	readonly names: Getter<ReadonlyMap<Moq.Path.Valid, string>>;

	readonly #remotes = new Signal<ReadonlyMap<Moq.Path.Valid, Remote>>(new Map());
	readonly #signals = new Effect();

	constructor() {
		const names = new Signal<ReadonlyMap<Moq.Path.Valid, string>>(new Map());
		this.names = names;

		this.#signals.run((effect) => {
			const named = new Map<Moq.Path.Valid, string>();
			// Hang names the user only on the camera, so a screen must not hide the name.
			for (const { identity, name } of effect.get(this.#remotes).values()) {
				named.set(identity, named.get(identity) || effect.get(name) || "");
			}
			for (const [identity, name] of named) named.set(identity, name || fallbackName(identity));
			names.set(named);
		});
	}

	/** Track the broadcast at `path`, published by `identity`, whose user it calls `name`. */
	add(path: Moq.Path.Valid, identity: Moq.Path.Valid, name: Getter<string | undefined>) {
		this.#remotes.update((prev) => new Map(prev).set(path, { identity, name }));
	}

	/** Stop tracking the broadcast at `path`, dropping its participant once they have none left. */
	remove(path: Moq.Path.Valid) {
		this.#remotes.update((prev) => {
			const next = new Map(prev);
			next.delete(path);
			return next;
		});
	}

	/** Forget everyone, as when we leave the room ourselves. */
	clear() {
		this.#remotes.set(new Map());
	}

	close() {
		this.#signals.close();
	}
}

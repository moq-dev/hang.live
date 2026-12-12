import type * as Moq from "@moq/net";
import { parse } from "@moq/room";
import { Effect, type Getter, Signal } from "@moq/signals";

/** Who hears participants come and go: the room's text-to-speech. */
export interface Announcer {
	joined(name: string): Promise<void>;
	left(name: string): Promise<void>;
}

/** Remote participants grouped by identity, so one person's camera and screen count once. */
export class Presence {
	/** How many remote participants are in the room. */
	readonly count: Getter<number>;

	readonly #count = new Signal(0);
	readonly #announcer: Announcer;
	readonly #participants = new Map<Moq.Path.Valid, Participant>();

	constructor(announcer: Announcer) {
		this.#announcer = announcer;
		this.count = this.#count;
	}

	/** Track the broadcast at `path`, whose user name is `name`; a path naming no participant is ignored. */
	add(path: Moq.Path.Valid, name: Getter<string | undefined>) {
		const parsed = parse(path);
		if (!parsed) return;

		let participant = this.#participants.get(parsed.identity);
		if (!participant) {
			participant = new Participant(this.#announcer);
			this.#participants.set(parsed.identity, participant);
			this.#count.set(this.#participants.size);
		}
		// A screen share's name is its title, not who is sharing.
		participant.add(path, parsed.kind === "camera" ? name : undefined);
	}

	/** Stop tracking the broadcast at `path`, announcing a leave once its participant has none left. */
	remove(path: Moq.Path.Valid) {
		const parsed = parse(path);
		if (!parsed) return;

		const participant = this.#participants.get(parsed.identity);
		if (!participant?.remove(path)) return;

		participant.leave();
		this.#participants.delete(parsed.identity);
		this.#count.set(this.#participants.size);
	}

	/** Forget everyone without announcing, as when we leave the room ourselves. */
	clear() {
		for (const participant of this.#participants.values()) participant.close();
		this.#participants.clear();
		this.#count.set(0);
	}
}

// One remote identity and the broadcasts it publishes.
class Participant {
	readonly #announcer: Announcer;
	// Each broadcast's user name, or undefined for one that doesn't name the participant.
	readonly #broadcasts = new Signal<ReadonlyMap<Moq.Path.Valid, Getter<string | undefined> | undefined>>(new Map());
	// The latest name, once the join has been announced under one.
	#name: string | undefined;
	readonly #signals = new Effect();

	constructor(announcer: Announcer) {
		this.#announcer = announcer;

		// Announce the join once, under the first name to arrive; later renames only update the leave.
		this.#signals.run((effect) => {
			for (const name of effect.get(this.#broadcasts).values()) {
				const value = name && effect.get(name);
				if (!value) continue;
				if (this.#name === undefined) void this.#announcer.joined(value);
				this.#name = value;
				return;
			}
		});
	}

	add(path: Moq.Path.Valid, name: Getter<string | undefined> | undefined) {
		this.#broadcasts.update((prev) => new Map(prev).set(path, name));
	}

	// Returns true once the participant has no broadcasts left.
	remove(path: Moq.Path.Valid): boolean {
		this.#broadcasts.update((prev) => {
			const next = new Map(prev);
			next.delete(path);
			return next;
		});
		return this.#broadcasts.peek().size === 0;
	}

	// Announce the leave only if the join was, so a peer gone before naming itself stays silent.
	leave() {
		this.close();
		if (this.#name !== undefined) void this.#announcer.left(this.#name);
	}

	close() {
		this.#signals.close();
	}
}

import type * as Moq from "@moq/net";
import { type Participant, Roster, type RosterProps } from "@moq/room";
import { type Dispose, Effect, type Getter, Signal } from "@moq/signals";
import { fallbackName } from "./name";

// Whom to discover, and how to watch what they publish.
interface RemotesProps extends RosterProps {
	/** Watch the broadcast at `path` until `effect` cleans up, returning the user name it carries. */
	watch: (effect: Effect, path: Moq.Path.Valid) => Getter<string | undefined>;
}

/** The remote participants, each watched once per camera and screen however many aliases they announce. */
export class Remotes {
	/** Each remote participant's latest name, by identity. */
	readonly names: Getter<ReadonlyMap<Moq.Path.Valid, string>>;

	readonly #names = new Signal<ReadonlyMap<Moq.Path.Valid, string>>(new Map());
	readonly #roster: Roster;
	readonly #watch: RemotesProps["watch"];
	readonly #active = new Map<Moq.Path.Valid, { participant: Participant; dispose: Dispose }>();
	readonly #signals = new Effect();

	constructor({ watch, ...props }: RemotesProps) {
		this.names = this.#names;
		this.#watch = watch;
		this.#roster = new Roster(props);
		this.#signals.cleanup(() => this.#roster.close());

		// Reconcile by hand, since rerunning on every change would restart everyone's tiles.
		this.#signals.run((effect) => {
			const participants = effect.get(this.#roster.out.participants);
			for (const [identity, { participant, dispose }] of this.#active) {
				// Someone who left and came back in one batch is a new participant.
				if (participants.get(identity) === participant) continue;
				dispose();
				this.#active.delete(identity);
			}
			for (const [identity, participant] of participants) {
				if (this.#active.has(identity)) continue;
				const dispose = this.#signals.run((effect) => this.#run(effect, identity, participant));
				this.#active.set(identity, { participant, dispose });
			}
		});
	}

	#run(effect: Effect, identity: Moq.Path.Valid, participant: Participant) {
		this.#names.update((prev) => new Map(prev).set(identity, fallbackName(identity)));
		effect.cleanup(() =>
			this.#names.update((prev) => {
				const next = new Map(prev);
				next.delete(identity);
				return next;
			}),
		);

		effect.run((effect) => {
			const path = effect.get(participant.camera);
			if (!path) return;
			const user = this.#watch(effect, path);
			effect.run((effect) => {
				// A reconnect clears the name until the camera answers again, so keep the last one.
				const name = effect.get(user);
				if (name) this.#names.update((prev) => new Map(prev).set(identity, name));
			});
		});

		// The screen names itself, such as "Ada's Screen (screen)", so the user's name comes only from the camera.
		effect.run((effect) => {
			const path = effect.get(participant.screen);
			if (path) this.#watch(effect, path);
		});
	}

	close() {
		this.#signals.close();
	}
}

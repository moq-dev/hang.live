import * as Moq from "@moq/net";
import { Effect, type Getter, Signal } from "@moq/signals";
import type * as Protocol from "./protocol";
import * as Relay from "./relay";

/** The relay grant `/room/:room/join` returns, with `lifetime` optional for non-renewing grants. */
export type Grant = Omit<Protocol.Grant, "lifetime"> & { lifetime?: number };

/** Where the active join attempt stands: awaiting its grant, holding one, or failed to grant or dial. */
export type State = { kind: "pending" } | { kind: "granted" } | { kind: "failed"; error: Error };

/** What a join drives: the room connection, the tokens it presents, and the identity we publish as. */
interface JoinProps {
	connection: { url: Signal<URL | undefined>; readonly error: Getter<Error | undefined> };
	tokens: Signal<readonly string[]>;
	identity: Signal<Moq.Path.Valid>;
	/** Changes when a renewal may be overdue, see {@link Relay.renew}. */
	wake?: Getter<number>;
}

// Published as until a grant names us, only ever with no relay URL set.
const PENDING = Moq.Path.from("pending");

/** One room session at a time: each {@link start} retires the previous session before awaiting a new grant. */
export class Join {
	/** The active attempt's state, failed too once its granted dial gives up. */
	readonly state: Getter<State>;

	#props: JoinProps;
	#attempt = new Signal<State>({ kind: "pending" });
	#signals = new Effect();

	constructor(props: JoinProps) {
		this.#props = props;
		const state = new Signal<State>({ kind: "pending" });
		this.state = state;
		this.#signals.run((effect) => {
			const attempt = effect.get(this.#attempt);
			const error = attempt.kind === "granted" ? effect.get(props.connection.error) : undefined;
			state.set(error ? { kind: "failed", error } : attempt);
		});
	}

	/**
	 * Leave the current room at once, then join with each grant `sign` returns until `signal` aborts. Abort the
	 * previous attempt's signal first. A cleared URL means a grant naming the same relay dials it afresh.
	 */
	start(sign: () => Promise<Grant>, signal: AbortSignal): void {
		const { connection, tokens, identity } = this.#props;
		connection.url.set(undefined);
		tokens.set([]);
		identity.set(PENDING);
		this.#attempt.set({ kind: "pending" });

		this.#run(sign, signal).catch((err: unknown) => {
			if (signal.aborted) return;
			console.error("Failed to join room", err);
			this.#attempt.set({ kind: "failed", error: err instanceof Error ? err : new Error(String(err)) });
		});
	}

	async #run(sign: () => Promise<Grant>, signal: AbortSignal): Promise<void> {
		const { connection, tokens, identity, wake } = this.#props;
		let granted = false;
		for await (const grant of Relay.renew(sign, signal, wake)) {
			// The identity before the URL, so the new room never sees us as the previous one. The token
			// before the URL too, so the dial the URL starts presents it.
			identity.set(Moq.Path.from(grant.path));
			tokens.set([grant.token]);
			connection.url.set(new URL(grant.relay));

			if (!granted) this.#attempt.set({ kind: "granted" });
			granted = true;
		}
	}

	close(): void {
		this.#signals.close();
	}
}

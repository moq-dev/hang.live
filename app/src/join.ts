import * as Moq from "@moq/net";
import { type Getter, Signal } from "@moq/signals";
import type * as Protocol from "./protocol";
import * as Relay from "./relay";

/** The relay grant `/room/:room/join` returns, with `lifetime` optional for non-renewing grants. */
export type Grant = Omit<Protocol.Grant, "lifetime"> & { lifetime?: number };

/** Where the active join attempt stands: awaiting its grant, holding one, or refused one. */
export type State = { kind: "pending" } | { kind: "granted" } | { kind: "failed"; error: Error };

/** What a join drives: the room connection, the tokens it presents, and the identity we publish as. */
interface JoinProps {
	connection: Pick<Moq.Connection, "url" | "status" | "error" | "retry">;
	tokens: Signal<readonly string[]>;
	identity: Signal<Moq.Path.Valid>;
	/** Changes when a renewal may be overdue, see {@link Relay.renew}. */
	wake?: Getter<number>;
}

// Published as until a grant names us, only ever with no relay URL set.
const PENDING = Moq.Path.from("pending");

/** One room session at a time: each {@link start} retires the previous session before awaiting a new grant. */
export class Join {
	#props: JoinProps;
	#state = new Signal<State>({ kind: "pending" });

	/** The active attempt's state. A grant outlives a dial that gives up, which {@link retry} repeats. */
	readonly state: Getter<State> = this.#state;

	constructor(props: JoinProps) {
		this.#props = props;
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
		this.#state.set({ kind: "pending" });

		this.#run(sign, signal).catch((err: unknown) => {
			if (signal.aborted) return;
			console.error("Failed to join room", err);
			this.#state.set({ kind: "failed", error: err instanceof Error ? err : new Error(String(err)) });
		});
	}

	/** Dial again with the grant already held, or call `rejoin` to {@link start} afresh when that can't help. */
	retry(rejoin: () => void): void {
		const { connection } = this.#props;
		// A relay that left by naming a host we won't follow is one MoQ never redials until the URL is set anew.
		const refused = connection.error.peek() instanceof Moq.Errors.RefusedRedirect;
		if (this.#state.peek().kind === "failed" || refused) rejoin();
		else connection.retry();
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

			// A dial the last token failed, such as by expiring, needn't wait out its backoff.
			if (granted && connection.status.peek() === "disconnected") connection.retry();

			if (!granted) this.#state.set({ kind: "granted" });
			granted = true;
		}
	}
}

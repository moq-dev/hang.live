import * as Moq from "@moq/net";
import { Effect, type Getter, Signal } from "@moq/signals";
import * as Relay from "./relay";
import Settings from "./settings";

/** The relay grant `/room/:room/join` returns. */
export interface Grant {
	path: string;
	url: string;
	relay?: string;
	token?: string;
	guest?: string;
	lifetime?: number;
}

/** Where the active join attempt stands: awaiting its grant, holding one, or failed to grant or dial. */
export type State = { kind: "pending" } | { kind: "granted" } | { kind: "failed"; error: Error };

/** What a join drives: the room connection, the tokens it presents, and the identity we publish as. */
export interface JoinProps {
	connection: { url: Signal<URL | undefined>; readonly error: Getter<Error | undefined> };
	tokens: Signal<readonly string[]>;
	identity: Signal<Moq.Path.Valid>;
}

// Published as until a grant names us, only ever with no relay URL set.
const PENDING = Moq.Path.from("pending");

type Attempt = { kind: "pending" } | { kind: "granted"; stale?: Error } | { kind: "failed"; error: Error };

/** One room session at a time: each {@link start} retires the previous session before awaiting a new grant. */
export class Join {
	/** The active attempt's state, failed too once its granted dial gives up. */
	readonly state: Getter<State>;

	#props: JoinProps;
	#attempt = new Signal<Attempt>({ kind: "pending" });
	#signals = new Effect();

	constructor(props: JoinProps) {
		this.#props = props;
		const state = new Signal<State>({ kind: "pending" });
		this.state = state;
		this.#signals.run((effect) => {
			const attempt = effect.get(this.#attempt);
			if (attempt.kind !== "granted") return state.set(attempt);
			// The connection clears the previous URL's error only once it starts dialing the new one, so an
			// error still left from before this grant is not its failure.
			const error = effect.get(props.connection.error);
			state.set(error && error !== attempt.stale ? { kind: "failed", error } : { kind: "granted" });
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
		const { connection, tokens, identity } = this.#props;
		let path: string | undefined;
		for await (const grant of Relay.renew(sign, signal)) {
			// A renewal for another identity means the API dropped our session or guest credential, and a
			// session that takes tokens only when dialing cannot publish as the new one: reload to dial afresh.
			if (path !== undefined && grant.path !== path) return window.location.reload();

			// The identity before the URL, so the new room never sees us as the previous one. The token
			// before the URL too, so the dial the URL starts presents it. An API rolled back past renewal
			// returns only `url`, with the token in its query.
			identity.set(Moq.Path.from(grant.path));
			tokens.set(grant.token ? [grant.token] : []);
			connection.url.set(new URL(grant.relay ?? grant.url));
			Settings.account.guest.set(grant.guest);

			if (path === undefined) this.#attempt.set({ kind: "granted", stale: connection.error.peek() });
			path = grant.path;
		}
	}

	close(): void {
		this.#signals.close();
	}
}

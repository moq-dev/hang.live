import * as Clock from "@moq/clock";
import { type Getter, race, Signal } from "@moq/signals";

// The waits between failed renewals: doubling from the first up to the last, which bounds how long a participant
// whose token expired stays out once the Worker answers again. The connection redials about twice as often.
const RETRY_MIN = Clock.Duration.secs(1);
const RETRY_MAX = Clock.Duration.secs(10);

// How often a wait checks whether the host slept, since timers and the monotonic clock may both stop
// while it does. About as long as the relay's QUIC idle timeout takes to drop a session that slept.
const SLEEP_CHECK = Clock.Duration.secs(10);

/**
 * Yield each grant `sign` returns until `signal` aborts, asking for the next once half of the latest
 * one's `lifetime` seconds passed; a grant without one ends the renewals. The other half covers a
 * hidden tab, whose timers a browser may hold back by a minute, and a Worker outage. A failed renewal is
 * retried with backoff until one succeeds, even past the token's expiry, as the connection keeps
 * redialing and takes up a new token once there is one. Only the first sign failing throws.
 *
 * Each change of `wake`, as when the page returns from a sleep or comes back online, checks at once whether
 * a renewal is due, and ends the wait after a failed one.
 */
export async function* renew<T extends { lifetime?: number }>(
	sign: () => Promise<T>,
	signal: AbortSignal,
	wake: Getter<number> = new Signal(0),
): AsyncGenerator<T, void, undefined> {
	let signed = false;
	let retry = RETRY_MIN;
	for (;;) {
		// Counted from before the request, so never later than the Worker's own count.
		const start = { now: Clock.now(), wall: Clock.wall() };
		const woken = wake.peek();
		let failed = false;
		let wait: Clock.Duration;
		try {
			const grant = await sign();
			if (signal.aborted) return;
			yield grant;
			if (grant.lifetime === undefined) return;
			signed = true;
			retry = RETRY_MIN;
			wait = Clock.Duration.secs(grant.lifetime).div(2);
		} catch (err) {
			if (signal.aborted) return;
			if (!signed) throw err;
			console.warn("failed to renew the relay token, retrying", err);
			// From the failure, as the request may have taken a while to fail.
			start.now = Clock.now();
			start.wall = Clock.wall();
			failed = true;
			wait = retry;
			retry = retry.mul(2).min(RETRY_MAX);
		}

		try {
			for (;;) {
				// Compared to before the request, so a wake while it was failing counts too.
				if (failed && wake.peek() !== woken) {
					retry = RETRY_MIN;
					break;
				}
				// The wall clock counts time asleep, and the monotonic one ignores the wall being set back.
				const passed = Clock.now().since(start.now).max(Clock.wall().since(start.wall));
				const left = wait.saturatingSub(passed);
				if (left.isZero()) break;
				await race([Clock.sleep(left.min(SLEEP_CHECK), { signal }), Signal.race(wake)]);
			}
		} catch {
			return;
		}
	}
}

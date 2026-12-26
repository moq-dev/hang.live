import { Effect, type Getter, Signal } from "@moq/signals";
import { onCleanup } from "solid-js";

/**
 * Counts each time the page may have slept or regained the network, until the current owner is disposed: timers
 * may have stood still and a request failed since, so waits on either should look again.
 */
export function wakes(): Getter<number> {
	const count = new Signal(0);
	const wake = () => count.update((n) => n + 1);

	const signals = new Effect();
	onCleanup(() => signals.close());
	signals.event(document, "visibilitychange", () => {
		if (!document.hidden) wake();
	});
	signals.event(document, "resume", wake);
	signals.event(window, "pageshow", wake);
	signals.event(window, "online", wake);
	return count;
}

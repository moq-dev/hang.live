import * as Clock from "@moq/clock";
import type { Effect } from "@moq/signals";

// One refresh of a 60 Hz display. Drawing for longer means the next frame is due before this one is done.
const REFRESH = Clock.Duration.millis(1000 / 60);

// The measurement timer can include a whole sleep or screen picker. Never repeat more than a second of it.
const MAX_REST = Clock.Duration.secs(1);

/**
 * Call `draw` before each repaint until `effect` closes, leaving time for video decoding.
 *
 * Browsers run a due repaint ahead of most other work, and video decoding needs a turn of the page for every
 * picture. Where a repaint outlasts a refresh, as without a GPU, repainting back to back would let through about one
 * picture each, and every video would fall ever further behind live. So a slow repaint rests as long as it took, up to MAX_REST.
 */
export function animate(effect: Effect, draw: (now: DOMHighResTimeStamp) => void) {
	let slow = false;
	let request: number;
	const next = () => {
		request = requestAnimationFrame(render);
	};
	const render = (now: DOMHighResTimeStamp) => {
		const start = Clock.now();
		// Asked for only after a slow repaint, since asking later could miss a refresh.
		const rest = slow;
		if (!rest) next();
		draw(now);
		// The browser paints right after this callback, often for longer than `draw`, and runs timers only then.
		// A timer of zero would not wait for it.
		effect.timer(() => {
			const took = Clock.now().since(start);
			slow = took.gt(REFRESH);
			if (rest) effect.timer(next, slow ? took.min(MAX_REST) : Clock.Duration.ZERO);
		}, Clock.Duration.millis(1));
	};
	next();
	effect.cleanup(() => cancelAnimationFrame(request));
}

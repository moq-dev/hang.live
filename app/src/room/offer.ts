import type { Effect } from "@moq/signals";
import * as DOM from "@moq/ui/dom";
import type { Input } from "./game";

interface OfferProps {
	/** Start the game for a visitor who asked with a keyboard or mouse, or by touch. Absent once they did, while it connects. */
	play?: (input: Input) => void;
	/** Connect to the game again. Set only once connecting to it failed. */
	retry?: () => void;
	/** Take the offer back. */
	dismiss: () => void;
}

/** Offer a lone visitor a game, in a line above the chat bar, until `effect` cleans up. */
export function offer(effect: Effect, { play, retry, dismiss }: OfferProps) {
	const root = DOM.create("div", {
		// Clear of the toolbar, which wraps onto up to three rows on a narrow screen (`WRAPPED_HEIGHT` in cabinet.ts).
		className:
			"fixed bottom-40 sm:bottom-20 left-1/2 z-[890] flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center rounded-full border border-white/30 bg-black/80 text-[13px] sm:text-sm font-bold text-white shadow-xl",
	});

	const label = DOM.create(play ? "button" : "div", {
		className: `flex items-center gap-1.5 sm:gap-2 rounded-full py-2.5 pl-3 sm:pl-4 text-left text-balance ${play ? "cursor-pointer hover:text-yellow-400" : ""}`,
	});
	label.append(
		DOM.create("span", { className: "icon-[mdi--gamepad-variant] shrink-0 text-xl text-yellow-400" }),
		play ? "Play a game over MoQ while you wait?" : retry ? "Couldn't reach the game" : "Connecting to the game…",
	);
	if (play) {
		// A click doesn't say what made it in every browser, but a finger always lands first.
		let input: Input = "keys";
		effect.event(label, "pointerdown", (e) => {
			input = e.pointerType === "touch" ? "touch" : "keys";
		});
		effect.event(label, "click", () => play(input));
	} else {
		label.setAttribute("role", retry ? "alert" : "status");
	}
	root.append(label);

	if (retry) {
		const again = DOM.create("button", {
			type: "button",
			className: "ml-3 shrink-0 cursor-pointer rounded-full bg-white/15 px-3 py-1.5 hover:bg-white/30",
		});
		again.append("Retry");
		effect.event(again, "click", retry);
		root.append(again);
	}

	const refuse = play ? "No thanks" : retry ? "Dismiss" : "Cancel";
	const close = DOM.create("button", {
		type: "button",
		className:
			"flex size-10 shrink-0 cursor-pointer items-center justify-center text-lg text-white/70 hover:text-white",
		title: refuse,
		attributes: { "aria-label": refuse },
	});
	close.append(DOM.create("span", { className: "icon-[mdi--close]" }));
	effect.event(close, "click", dismiss);

	root.append(close);
	DOM.render(effect, document.body, root);
}

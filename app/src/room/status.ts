import * as Clock from "@moq/clock";
import { type Effect, type Getter, Signal } from "@moq/signals";
import * as DOM from "@moq/ui/dom";
import type { Broadcast } from "./broadcast";
import { fallbackName } from "./name";
import type { WatchBroadcast } from "./watch";

type Media<K extends "video" | "audio"> = Pick<WatchBroadcast[K], "active" | "error" | "unsupported">;

/** What the badge reads of a remote broadcast. */
interface Source {
	status: WatchBroadcast["status"];
	video: Media<"video"> & Pick<WatchBroadcast["video"], "frame" | "stalled">;
	audio: Media<"audio">;
}

/** Why a tile isn't playing: waiting on a picture, or stopped until something changes. */
export type Trouble =
	| { kind: "buffering" }
	| {
			kind: "stopped";
			text: string;
			/** Whether a new player could get past it. */
			retry: boolean;
	  };

// A picture that froze is already half a second late, so a first one gets as long before it counts as late.
const STARTUP = Clock.Duration.millis(500);

const KINDS = ["video", "audio"] as const;

// Keeps a badge clear of the toolbar along the bottom of the window, whose chat box would take the retry's click.
const TOOLBAR = 72;

/** What keeps `source` from playing, or undefined while it plays or has nothing to play. */
export function trouble(effect: Effect, source: Source): Getter<Trouble | undefined> {
	const stopped = effect.computed((effect): Trouble | undefined => {
		const status = effect.get(source.status);
		if (status === "unsupported") return { kind: "stopped", text: "Unsupported broadcast", retry: false };
		if (status === "error") return { kind: "stopped", text: "Broadcast failed", retry: true };
		if (status !== "live") return undefined;

		const unsupported = KINDS.filter((kind) => effect.get(source[kind].unsupported));
		// An error outlives the media it stopped, so once a peer turns that off nothing is wrong.
		const failed = KINDS.filter(
			(kind) =>
				!unsupported.includes(kind) &&
				effect.get(source[kind].active) !== undefined &&
				effect.get(source[kind].error),
		);
		const text = [
			...unsupported.map((kind) => `Unsupported ${kind} codec`),
			...failed.map((kind) => `${kind === "video" ? "Video" : "Audio"} failed`),
		];
		return text.length ? { kind: "stopped", text: text.join(", "), retry: failed.length > 0 } : undefined;
	});

	const waiting = effect.computed(
		(effect) =>
			effect.get(source.status) === "live" &&
			effect.get(source.video.active) !== undefined &&
			effect.get(source.video.stalled) === true,
	);
	const painted = effect.computed((effect) => effect.get(source.video.frame) !== undefined);
	const late = new Signal(false);
	effect.run((effect) => {
		if (!effect.get(waiting)) return;
		effect.cleanup(() => late.set(false));
		if (effect.get(painted)) late.set(true);
		else effect.timer(() => late.set(true), STARTUP);
	});

	return effect.computed(
		(effect) => effect.get(stopped) ?? (effect.get(late) ? ({ kind: "buffering" } as const) : undefined),
	);
}

/** Show what keeps a remote tile from playing in a badge at its bottom, with a retry where one can help. */
export function badge(effect: Effect, tile: Broadcast, source: WatchBroadcast) {
	const root = DOM.create("div", {
		className:
			"fixed w-max -translate-x-1/2 -translate-y-full flex items-center gap-2 rounded-full bg-black/80 px-3 py-1 text-xs font-bold text-white shadow-lg pointer-events-none select-none",
	});
	const icon = DOM.create("span", { attributes: { "aria-hidden": "true" } });
	// Only a stop is announced, since a poor connection buffers over and over.
	const text = DOM.create("span", { className: "empty:absolute", attributes: { role: "status" } });
	const buffering = DOM.create("span", {}, "Buffering");
	const retry = DOM.create("button", {
		type: "button",
		className: "shrink-0 cursor-pointer py-1 underline pointer-events-auto",
	});
	retry.textContent = "Retry";
	root.append(icon, text, buffering, retry);
	effect.event(retry, "click", () => source.retry());
	// Leaving the canvas ends a drag, so let one pass beneath the button.
	effect.event(window, "mousedown", (event) => {
		if (event.target !== retry) retry.style.pointerEvents = "none";
	});
	effect.event(window, "mouseup", () => {
		retry.style.pointerEvents = "";
	});

	effect.run((effect) => {
		retry.ariaLabel = `Retry ${effect.get(source.user.name) || fallbackName(tile.path)}`;
	});

	const current = trouble(effect, source);
	effect.run((effect) => {
		const now = effect.get(tile.visible) ? effect.get(current) : undefined;
		// Faded rather than removed, so a screen reader knows the status before its text changes.
		root.style.opacity = now ? "1" : "0";
		text.textContent = now?.kind === "stopped" ? now.text : "";
		buffering.hidden = now?.kind !== "buffering";
		retry.hidden = !(now?.kind === "stopped" && now.retry);
		icon.className = `shrink-0 text-base ${now?.kind === "stopped" ? "icon-[mdi--alert-circle-outline] text-red-400" : "icon-[mdi--loading] animate-spin"}`;
	});

	tile.overlay(effect, root, (rect, canvas) => {
		const inset = 8;
		root.style.left = `${Math.round(rect.x + rect.width / 2)}px`;
		root.style.top = `${Math.round(Math.min(rect.bottom, canvas.bottom - TOOLBAR) - inset)}px`;
		root.style.maxWidth = `${Math.max(0, Math.round(rect.width) - 2 * inset)}px`;
	});

	DOM.render(effect, document.body, root);
}

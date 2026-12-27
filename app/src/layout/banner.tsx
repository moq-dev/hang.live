import type { JSX } from "@solidjs/web";

/** An alert over the room, under its header, with one `action` that may fix what it reports. */
export function Banner(props: { action: string; onAction: () => void; children: JSX.Element }): JSX.Element {
	return (
		// Above what floats over the tiles (`Broadcast.overlay`), which would cover the button.
		<div
			role="alert"
			class="relative z-[901] mt-3 mx-auto flex max-w-full items-center gap-3 rounded-lg border border-red-500/60 bg-black/90 py-2 pl-4 pr-2 text-sm text-white shadow-xl"
		>
			<span class="icon-[mdi--alert] shrink-0 text-lg text-red-400" />
			<span class="min-w-0 break-words">{props.children}</span>
			<button
				type="button"
				onClick={() => props.onAction()}
				class="shrink-0 rounded-md bg-white/15 px-3 py-1.5 font-semibold transition-all cursor-pointer hover:bg-white/30"
			>
				{props.action}
			</button>
		</div>
	);
}

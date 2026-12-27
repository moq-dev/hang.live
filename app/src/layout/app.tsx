import type * as Moq from "@moq/net";
import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { createSignal, onCleanup } from "solid-js";
import { Logo } from "./logo";
import { StatusBanner, StatusPill } from "./status";

// The layout inside a room, under its header.
export default function App(props: { children: JSX.Element; connection: Moq.Connection; retry: () => void }) {
	return (
		<div class="p-4 mx-auto w-full flex flex-col min-h-screen">
			<Header connection={props.connection} />
			<StatusBanner connection={props.connection} retry={props.retry} />
			{props.children}
		</div>
	);
}

function Header(props: { connection: Moq.Connection }) {
	return (
		<header class="flex flex-wrap items-center justify-between leading-none text-xl">
			<Logo connection={props.connection} />
			<StatusPill connection={props.connection} />
			<RoomNav />
		</header>
	);
}

/** Links and sharing controls for the current room. */
export function RoomNav() {
	const location = useLocation();
	const [copied, setCopied] = createSignal<"copied" | "failed" | undefined>(undefined);
	let timer: ReturnType<typeof setTimeout> | undefined;
	onCleanup(() => clearTimeout(timer));

	const share = async () => {
		try {
			await navigator.clipboard.writeText(window.location.href);
			setCopied("copied");
		} catch (err) {
			// Denied permission or an insecure context; say so instead of claiming success.
			console.error("Failed to copy link", err);
			setCopied("failed");
		}

		clearTimeout(timer);
		timer = setTimeout(() => setCopied(undefined), 3000);
	};

	return (
		<nav class="relative ml-auto flex items-center gap-1 md:gap-3 md:p-3">
			<a
				href={location.pathname}
				target="_blank"
				rel="noopener"
				title="Join again from a new tab, as another peer"
				class="flex items-center gap-2 p-2 text-white hover:text-link-hue hover:bg-gray-700 backdrop-blur-sm rounded-lg transition-all cursor-pointer text-base"
			>
				<span class="icon-[mdi--tab-plus] text-xl" />
				<span class="sr-only md:not-sr-only">Open 2nd tab</span>
			</a>
			<a
				href="/"
				aria-label="Leave room"
				title="Leave"
				class="p-2 text-white hover:text-red-500 hover:bg-gray-700 backdrop-blur-sm rounded-lg transition-all cursor-pointer"
			>
				<span class="icon-[mdi--exit-run]" />
			</a>
			<button
				type="button"
				onClick={share}
				aria-label="Copy room link"
				title="Copy link"
				class="p-2 text-white hover:text-blue-400 hover:bg-gray-700 backdrop-blur-sm rounded-lg transition-all cursor-pointer"
			>
				<span class="icon-[mdi--share-variant]" />
			</button>
			{/* Mounted even while empty, since a screen reader only announces changes to a region it already knows. */}
			<span
				role="status"
				class="absolute top-full right-0 w-max max-w-[calc(100vw-2rem)] px-2 text-sm text-right"
			>
				{copied() === "copied"
					? "Copied to clipboard"
					: copied() === "failed"
						? "Couldn't copy, copy the address bar instead"
						: ""}
			</span>
		</nav>
	);
}

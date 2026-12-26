import type * as Moq from "@moq/net";
import { useLocation } from "@solidjs/router";
import { createSignal, type JSX, onCleanup, Show } from "solid-js";
import Tooltip from "../components/tooltip";
import { isMobile } from "../util/mobile";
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
	const mobile = isMobile();
	const [showMobileNav, setShowMobileNav] = createSignal(false);

	return (
		<header class="flex max-md:flex-wrap items-center justify-between leading-none text-xl relative transition-all duration-300">
			{/* Removed, not just hidden, so the open navigation has the full width. */}
			<Show when={!mobile() || !showMobileNav()}>
				<Logo connection={props.connection} />
			</Show>
			<StatusPill connection={props.connection} />
			<nav class="rounded p-3 flex items-center gap-3 transition-all duration-300 ease-in-out">
				<Show
					when={!mobile()}
					fallback={
						<Show
							when={!showMobileNav()}
							fallback={
								<>
									<div
										class="flex items-center gap-3 transition-all duration-300 ease-in-out"
										style={{
											animation: "slideInFromRight 0.3s ease-out",
										}}
									>
										<RoomNav />
									</div>
									<button
										type="button"
										onClick={() => setShowMobileNav(false)}
										class="p-2 text-red-500 hover:text-red-400 hover:bg-gray-700 rounded-lg transition-all cursor-pointer"
										aria-label="Close navigation"
										style={{
											animation: "fadeIn 0.2s ease-out",
										}}
									>
										<span class="icon-[mdi--close]" />
									</button>
									<style>
										{`
											@keyframes slideInFromRight {
												from {
													opacity: 0;
													transform: translateX(20px);
												}
												to {
													opacity: 1;
													transform: translateX(0);
												}
											}
											@keyframes fadeIn {
												from {
													opacity: 0;
												}
												to {
													opacity: 1;
												}
											}
										`}
									</style>
								</>
							}
						>
							{/* Mobile: Just hamburger button */}
							<button
								type="button"
								onClick={() => setShowMobileNav(true)}
								class="p-2 text-white hover:text-gray-300 hover:bg-gray-700 rounded-lg transition-all cursor-pointer"
								aria-label="Open navigation"
							>
								<span class="icon-[mdi--menu]" />
							</button>
						</Show>
					}
				>
					{/* Desktop: Show all nav items */}
					<RoomNav />
				</Show>
			</nav>
		</header>
	);
}

function RoomNav() {
	const location = useLocation();
	const mobile = isMobile();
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
		<>
			<Tooltip content="Join again from a new tab, as another peer" position="bottom">
				<a
					href={location.pathname}
					target="_blank"
					rel="noopener"
					class="flex items-center gap-2 p-2 text-white hover:text-link-hue hover:bg-gray-700 rounded-lg transition-all cursor-pointer text-base"
				>
					<span class="icon-[mdi--tab-plus] text-xl" />
					<span class={mobile() ? "sr-only" : undefined}>Open 2nd tab</span>
				</a>
			</Tooltip>
			<Tooltip content="Leave" position="bottom">
				<a
					href="/"
					class="p-2 text-white hover:text-red-500 hover:bg-gray-700 rounded-lg transition-all cursor-pointer"
				>
					<span class="icon-[mdi--exit-run]" />
				</a>
			</Tooltip>
			<Tooltip
				content={
					copied() === "copied"
						? "Copied to clipboard"
						: copied() === "failed"
							? "Couldn't copy, copy the address bar instead"
							: "Copy link"
				}
				position="bottom"
				force={copied() !== undefined}
			>
				<button
					type="button"
					onClick={share}
					aria-label="Copy room link"
					class="p-2 text-white hover:text-blue-400 hover:bg-gray-700 rounded-lg transition-all cursor-pointer"
					classList={{
						"animate-pulse": copied() === "copied",
					}}
				>
					<span class="icon-[mdi--share-variant]" />
				</button>
			</Tooltip>
		</>
	);
}

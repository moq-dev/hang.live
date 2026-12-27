import type { JSX } from "@solidjs/web";
import { Logo } from "./logo";

// The layout outside a room, with the logo and contact links.
export default function Web(props: { children: JSX.Element }) {
	return (
		<div class="p-4 mx-auto w-full flex flex-col max-w-[1150px]">
			<header class="flex items-center justify-between leading-none text-xl">
				<Logo />
			</header>

			<div class="w-full h-1 rounded-full my-2 bg-link-hue" />

			<main class="flex flex-col relative p-4 sm:p-8 w-full bg-black text-white rounded-lg">
				{props.children}
			</main>

			<footer class="flex justify-center items-center gap-4 mt-4 sm:mt-8 leading-none text-xl text-center text-gray-400">
				<a
					href="https://discord.gg/SRG9gu6BdE"
					target="_blank"
					rel="noopener noreferrer"
					class="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-all cursor-pointer"
					title="Join Discord"
					aria-label="Join Discord"
				>
					<span class="icon-[mdi--discord]" />
				</a>
				<a
					href="https://github.com/moq-dev/hang.live"
					target="_blank"
					rel="noopener noreferrer"
					class="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-all cursor-pointer"
					title="Source on GitHub"
					aria-label="Source on GitHub"
				>
					<span class="icon-[mdi--github]" />
				</a>
				<a
					href="mailto:hello@hang.live"
					class="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-all cursor-pointer"
					title="Email us"
					aria-label="Email us"
				>
					<span class="icon-[mdi--email]" />
				</a>
				<a href="/privacy" class="p-2 text-sm hover:text-white hover:bg-gray-700 rounded-lg transition-all">
					Privacy
				</a>
			</footer>
		</div>
	);
}

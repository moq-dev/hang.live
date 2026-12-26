import type { JSX } from "@solidjs/web";
import CreateHang from "./components/create";
import Layout from "./layout/web";

// What a visitor can try once in a room, each riding on MoQ.
const FEATURES = [
	{ icon: "icon-[mdi--tab-plus]", text: "Open a 2nd tab to join as another peer, no sign-up." },
	{ icon: "icon-[mdi--magnify-scan]", text: "Inspect MoQ to watch live tracks and simulcast switches." },
	{ icon: "icon-[mdi--cursor-move]", text: "Drag and zoom tiles; everyone sees it move." },
	{ icon: "icon-[mdi--headphones]", text: "Spatial audio pans voices to where their tiles sit." },
];

// The landing page: what Hang is and a form to start or join a room. It opens no relay connection or WebGL canvas.
export function About(): JSX.Element {
	return (
		<Layout>
			<div class="flex flex-col gap-8 max-w-2xl w-full mx-auto">
				<div class="flex flex-col gap-3">
					<h1 class="text-4xl sm:text-5xl font-bold leading-tight">
						Video conferencing over{" "}
						<a href="https://moq.dev" class="underline decoration-link-hue underline-offset-4">
							Media over QUIC
						</a>
					</h1>
					<p class="text-lg text-gray-300">
						Every camera, microphone, screen share, chat message, and cursor travels through MoQ. No WebRTC.
					</p>
				</div>

				<section aria-label="Start or join a room" class="rounded-2xl border border-gray-800 p-6">
					<CreateHang />
				</section>

				<ul class="grid sm:grid-cols-2 gap-3 text-gray-300">
					{FEATURES.map((feature) => (
						<li class="flex items-start gap-3">
							<span class={`${feature.icon} text-xl text-link-hue shrink-0 mt-0.5`} />
							<span>{feature.text}</span>
						</li>
					))}
				</ul>

				<div class="flex flex-wrap gap-3">
					<a
						href="https://github.com/moq-dev/hang.live"
						target="_blank"
						rel="noopener noreferrer"
						class="flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-700 hover:bg-gray-800 transition-colors"
					>
						<span class="icon-[mdi--github]" />
						Source
					</a>
					<a
						href="https://moq.dev"
						target="_blank"
						rel="noopener noreferrer"
						class="flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-700 hover:bg-gray-800 transition-colors"
					>
						<span class="icon-[mdi--open-in-new]" />
						moq.dev
					</a>
					<a
						href="https://github.com/moq-dev/moq"
						target="_blank"
						rel="noopener noreferrer"
						class="flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-700 hover:bg-gray-800 transition-colors"
					>
						<span class="icon-[mdi--github]" />
						MoQ libraries
					</a>
				</div>
			</div>
		</Layout>
	);
}

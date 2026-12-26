import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { type Connection, trackStatus } from "./status";

// The hang.live logo, which shows whether the connection is live, and neither until it first settles.
export function Logo(props: { connection?: Connection }) {
	const status = props.connection ? trackStatus(props.connection) : undefined;
	const text = () => {
		switch (status?.().kind) {
			case "connecting":
				return undefined;
			case "reconnecting":
			case "offline":
				return "offline";
			default:
				return "live";
		}
	};

	const [hover, setHover] = createSignal<boolean>(false);

	const [hang, setHang] = createSignal<string>(`/image/hang/0.svg`);
	const [live, setLive] = createSignal<string>(`/image/live/0.svg`);
	const [offline, setOffline] = createSignal<string>(`/image/offline/0.svg`);

	// Helper function to cycle through images
	const createImageCycler = (folder: string, count: number, setter: (src: string) => void) => {
		createEffect(() => {
			if (!hover()) return;

			let active = true;
			const cycleImage = async () => {
				while (active && hover()) {
					const id = Math.floor(Math.random() * count);
					const img = new Image();

					// Wait for image to load before switching
					await new Promise<void>((resolve) => {
						img.onload = () => resolve();
						img.onerror = () => resolve(); // Continue even if image fails to load
						img.src = `/image/${folder}/${id}.svg`;
					});

					if (active && hover()) {
						setter(img.src);
						// Wait 150ms before next image
						await new Promise((resolve) => setTimeout(resolve, 150));
					}
				}
			};

			void cycleImage();
			onCleanup(() => {
				active = false;
			});
		});
	};

	// Create image cyclers for each type
	createImageCycler("hang", 10, setHang);
	createImageCycler("live", 11, setLive);
	createImageCycler("offline", 6, setOffline);

	return (
		<a
			href="/"
			class="rounded bg-black/80 backdrop-blur-sm px-4 py-2 text-2xl text-white hover:bg-gray-700 hover:text-gray-100 transition-all cursor-pointer flex gap-4"
			onmouseover={() => setHover(true)}
			onmouseleave={() => setHover(false)}
		>
			<img src={hang()} alt="hang" class="w-24" />
			<Show when={text()}>
				{(text) => (
					<img
						src={text() === "offline" ? offline() : live()}
						alt={text()}
						class={text() === "offline" ? "w-20" : "w-10"}
					/>
				)}
			</Show>
		</a>
	);
}

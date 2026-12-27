import { Show } from "solid-js";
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

	return (
		<a
			href="/"
			class="rounded bg-black/80 backdrop-blur-sm px-4 py-2 text-2xl text-white hover:bg-gray-700 hover:text-gray-100 transition-all cursor-pointer flex gap-4"
		>
			<img src="/image/hang/0.svg" alt="hang" class="w-24" />
			<Show when={text()}>
				{(text) => (
					<img src={`/image/${text()}/0.svg`} alt={text()} class={text() === "offline" ? "w-20" : "w-10"} />
				)}
			</Show>
		</a>
	);
}

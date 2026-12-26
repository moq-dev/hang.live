import type * as Moq from "@moq/net";
import { createMemo } from "solid-js";
import { solid } from "../util/solid";

// The hang.live logo, which shows whether the connection is live.
export function Logo(props: { connection?: Moq.Connection }) {
	const status = props.connection ? solid(props.connection.status) : () => "connected";

	const text = createMemo(() => {
		if (status() === "disconnected") return "offline";
		return "live";
	});

	return (
		<a
			href="/"
			class="rounded bg-black/80 backdrop-blur-sm px-4 py-2 text-2xl text-white hover:bg-gray-700 hover:text-gray-100 transition-all cursor-pointer flex gap-4"
		>
			<img src="/image/hang/0.svg" alt="hang" class="w-24" />
			<img src={`/image/${text()}/0.svg`} alt={text()} class={status() === "disconnected" ? "w-20" : "w-10"} />
		</a>
	);
}

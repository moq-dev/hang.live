import * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, For, onCleanup, Show } from "solid-js";
import * as Api from "./api";
import { Controls } from "./controls";
import { Join } from "./join";
import AppLayout from "./layout/app";
import { Banner } from "./layout/banner";
import WebLayout from "./layout/web";
import { Room } from "./room";
import type { Canvas } from "./room/canvas";
import { NetworkDebug } from "./room/debug";
import { DEMO } from "./room/game";
import { Local } from "./room/local";
import { solid } from "./util/solid";
import { wakes } from "./util/wake";

import "@moq/watch/support/element";
import "@moq/publish/support/element";
import Settings from "./settings";

// Mount a fresh page per room and enter as soon as its grant arrives.
export function Sup(props: { canvas: Canvas; room: string }): JSX.Element {
	if (!props.canvas.supported) return <WebGLUnsupported />;

	// Renewed tokens reach the live session over AUTH on moq-lite 07, and otherwise the next dial.
	const tokens = new Signal<readonly string[]>([]);
	const connection = new Moq.Connection({ enabled: true, tokens });
	onCleanup(() => connection.close());

	const local = new Local({ connection });
	onCleanup(() => local.close());

	// Stop capture whenever the toolbar goes away, including while requesting a fresh grant
	// after a refused redirect. An ordinary redial leaves the room and its controls mounted.
	const stopCapture = () => {
		local.core.camera.enabled.set(false);
		local.core.microphone.enabled.set(false);
		local.core.screen.enabled.set(false);
	};
	onCleanup(stopCapture);

	const join = new Join({ connection, tokens, identity: local.identity, wake: wakes() });
	const [attempt, setAttempt] = createSignal(0);

	// A retry abandons any request still in flight.
	createEffect(
		() => ({ room: props.room, attempt: attempt() }),
		({ room }) => {
			const abort = new AbortController();
			// Every renewal names the same identity, as this tab's secret derives it.
			join.start(() => Api.join(room, abort.signal), abort.signal);
			return () => abort.abort();
		},
	);
	const rejoin = () => {
		stopCapture();
		setAttempt((n) => n + 1);
	};

	const state = solid(join.state);
	createEffect(state, ({ kind }) => {
		if (kind === "failed") stopCapture();
	});
	const error = () => {
		const current = state();
		return current.kind === "failed" ? current.error.message || "the connection failed" : undefined;
	};

	return (
		<Show
			when={state().kind === "granted"}
			fallback={
				<div class="relative mx-auto mt-6 flex max-w-full flex-wrap items-center justify-center gap-3 rounded-xl border border-white/20 bg-black/80 px-4 py-2 text-sm shadow-lg">
					<Show when={error()} fallback={<span role="status">Connecting…</span>}>
						{(message) => (
							<>
								<span role="alert" class="wrap-anywhere text-red-300">
									Couldn't join this hang: {message()}
								</span>
								<a href="/" class="px-2 py-2 hover:text-white">
									Home
								</a>
							</>
						)}
					</Show>
					<button
						type="button"
						class="flex cursor-pointer items-center gap-1 rounded-md bg-white/10 px-3 py-2 font-medium hover:bg-white/20"
						onClick={rejoin}
					>
						<span class="icon-[mdi--refresh]" /> Retry
					</button>
				</div>
			}
		>
			<App
				connection={connection}
				retry={() => join.retry(rejoin)}
				canvas={props.canvas}
				room={props.room}
				local={local}
			/>
		</Show>
	);
}

function WebGLUnsupported(): JSX.Element {
	return (
		<WebLayout>
			<h1 class="text-2xl font-bold mb-4">WebGL2 is required</h1>
			<p class="mb-4">This room needs WebGL2 to render video, but it is unavailable in your browser.</p>
			<p>Use a browser with WebGL2 enabled and reload the page.</p>
		</WebLayout>
	);
}

function App(props: {
	connection: Moq.Connection;
	retry: () => void;
	canvas: Canvas;
	room: string;
	local: Local;
}): JSX.Element {
	const room = new Room({
		canvas: props.canvas,
		local: props.local,
		connection: props.connection,
		demo: DEMO,
	});
	onCleanup(() => room.close());

	// Let the header and alerts wrap on narrow screens without covering Retry with the diagnostics panel.
	const diagnostics = (<div class="relative" />) as HTMLDivElement;
	const network = new NetworkDebug(room.connection, room.space.debugs, diagnostics);
	onCleanup(() => network.close());

	// A swipe or pinch on the room background must not reach the browser, where pull-to-refresh or page zoom
	// would drop or disrupt the call.
	const element = props.canvas.element;
	element.classList.add("touch-none");
	onCleanup(() => element.classList.remove("touch-none"));

	const names = solid(room.remotes.names);

	const audioEnabled = solid(Settings.audio.enabled);
	const suspended = solid(room.suspended);
	const resume = () => {
		// Start every context in the same user gesture, even if one resume stays pending.
		for (const context of suspended()) {
			void context.resume().catch((error) => console.warn("Could not resume remote audio", error));
		}
	};

	return (
		<AppLayout connection={room.connection} retry={props.retry}>
			<moq-watch-support class="relative z-[890] self-center rounded-xl bg-black/90" prop:show="error" />
			<moq-publish-support class="relative z-[890] self-center rounded-xl bg-black/90" prop:show="error" />
			<Show when={audioEnabled() && suspended().size > 0}>
				<button
					type="button"
					class="relative z-[890] flex items-center gap-2 self-center rounded-full border border-white/30 bg-black/80 px-4 py-2 text-sm font-semibold text-white shadow-lg backdrop-blur-sm cursor-pointer hover:bg-gray-800"
					onClick={resume}
				>
					<span class="icon-[mdi--volume-high] text-lg text-link-hue" />
					Tap to enable sound
				</button>
			</Show>
			{/* The canvas draws the peers, so list them for screen readers. WebKit drops a list's role without a marker. */}
			<ul class="sr-only list-disc" aria-label="Others in this hang">
				{/* Keyed by identity, so a rename updates its entry in place. */}
				<For each={[...names().keys()]}>{(identity) => <li>{names().get(identity)}</li>}</For>
			</ul>
			<CanvasBanner outage={props.canvas.outage} />
			{diagnostics}
			<Controls name={props.room} room={room} local={props.local} canvas={props.canvas} />
		</AppLayout>
	);
}

// Explains a blank room while the browser has the canvas's WebGL2 context lost, which it may never give back.
function CanvasBanner(props: { outage: Canvas["outage"] }): JSX.Element {
	const outage = solid(props.outage);
	return (
		<Show when={outage()}>
			{(outage) => (
				<Banner action="Reload" onAction={() => location.reload()}>
					{outage() === "lost"
						? "Graphics context lost — restoring…"
						: "Couldn't restore the graphics context"}
				</Banner>
			)}
		</Show>
	);
}

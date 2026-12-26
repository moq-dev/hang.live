import * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, For, onCleanup, Show } from "solid-js";
import * as Api from "./api";
import { Controls } from "./controls";
import { Join } from "./join";
import AppLayout from "./layout/app";
import WebLayout from "./layout/web";
import { Room } from "./room";
import type { Canvas } from "./room/canvas";
import { DEMO } from "./room/game";
import { Local } from "./room/local";
import { solid } from "./util/solid";
import { wakes } from "./util/wake";

import "@moq/watch/support/element";
import "@moq/publish/support/element";
import { Sound } from "./room/sound";
import Settings from "./settings";

// Mount a fresh page per room and enter as soon as its grant arrives.
export function Sup(props: { canvas: Canvas; room: string }): JSX.Element {
	if (!props.canvas.supported) return <WebGLUnsupported />;

	// Renewed tokens reach the live session over AUTH on moq-lite 07, and otherwise the next dial.
	const tokens = new Signal<readonly string[]>([]);
	const connection = new Moq.Connection({ enabled: true, tokens });
	onCleanup(() => connection.close());

	const sound = new Sound({ enabled: Settings.audio.enabled });
	onCleanup(() => sound.close());

	const local = new Local({ connection });
	onCleanup(() => local.close());

	// A failed dial removes the toolbar but keeps Local alive for Retry. Stop capture there
	// and on leaving the room, since the camera and microphone switches outlive Local.
	const stopCapture = () => {
		local.core.camera.enabled.set(false);
		local.core.microphone.enabled.set(false);
		local.core.screen.enabled.set(false);
	};
	onCleanup(stopCapture);

	const join = new Join({ connection, tokens, identity: local.identity, wake: wakes() });
	onCleanup(() => join.close());
	const [attempt, setAttempt] = createSignal(0);

	// A retry abandons any request still in flight.
	createEffect(
		() => {
			attempt();
			return props.room;
		},
		(room) => {
			const abort = new AbortController();
			// Every renewal names the same identity, as this tab's secret derives it.
			join.start(() => Api.join(room, abort.signal), abort.signal);
			return () => abort.abort();
		},
	);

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
						onClick={() => setAttempt((n) => n + 1)}
					>
						<span class="icon-[mdi--refresh]" /> Retry
					</button>
				</div>
			}
		>
			<App connection={connection} canvas={props.canvas} room={props.room} sound={sound} local={local} />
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
	canvas: Canvas;
	sound: Sound;
	room: string;
	local: Local;
}): JSX.Element {
	const room = new Room({
		canvas: props.canvas,
		local: props.local,
		sound: props.sound,
		connection: props.connection,
		demo: DEMO,
	});
	onCleanup(() => room.close());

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
		<AppLayout connection={room.connection}>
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
			<Controls name={props.room} room={room} local={props.local} canvas={props.canvas} />
		</AppLayout>
	);
}

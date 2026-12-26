import * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import { createEffect, createMemo, createSelector, createSignal, For, Match, onCleanup, Show, Switch } from "solid-js";
import type { JSX } from "solid-js/jsx-runtime";
import * as Api from "./api";
import { Badge } from "./components/badge";
import Gradient from "./components/gradient";
import Profile from "./components/profile";
import { Controls } from "./controls";
import { Join, type State } from "./join";
import AppLayout from "./layout/app";
import { Banner } from "./layout/banner";
import { reason } from "./layout/status";
import WebLayout from "./layout/web";
import { PreviewRoom } from "./preview";
import { Room } from "./room";
import type { Canvas } from "./room/canvas";
import { DEMO } from "./room/game";
import { Local } from "./room/local";
import { solid } from "./util/solid";

import "@moq/watch/support/element";
import "@moq/publish/support/element";
import { Sound } from "./room/sound";
import Settings from "./settings";

// The room page: a preview before joining, then the canvas and controls.
export function Sup(props: { canvas: Canvas; room: string }): JSX.Element {
	if (!props.canvas.supported) return <WebGLUnsupported />;

	// Renewed tokens reach the live session over AUTH on moq-lite 07, and otherwise the next dial.
	const tokens = new Signal<readonly string[]>([]);
	const connection = new Moq.Connection({ enabled: true, tokens });
	onCleanup(() => connection.close());

	const sound = new Sound({ enabled: Settings.audio.enabled });
	onCleanup(() => sound.close());

	// Create the local broadcasts (camera and screen)
	const local = new Local({ connection });
	onCleanup(() => local.close());

	// Leave the room when the component is unmounted for whatever reason
	onCleanup(() => Local.join.set(false));

	const join = new Join({ connection, tokens, identity: local.identity });
	const [attempt, setAttempt] = createSignal(0);

	// Rejoin whenever the room changes, abandoning any request still in flight.
	createEffect(() => {
		attempt();
		const room = props.room;
		const abort = new AbortController();
		onCleanup(() => abort.abort());

		// Every renewal names the same identity, as this tab's secret derives it.
		join.start(() => Api.join(room, abort.signal), abort.signal);
	});

	const state = solid(join.state);
	// Create sets `Local.join` before the grant, so the room opens only once one is held.
	const publish = solid(local.camera.enabled);

	return (
		<Show
			when={publish() && state().kind === "granted"}
			fallback={
				<Preview
					room={props.room}
					local={local}
					sound={sound}
					connection={connection}
					state={state()}
					rejoin={() => setAttempt((n) => n + 1)}
				/>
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
		// name: props.room,
		canvas: props.canvas,
		local: props.local,
		sound: props.sound,
		connection: props.connection,
		demo: DEMO,
	});
	onCleanup(() => room.close());

	// A swipe or pinch on the joined room's background must not reach the browser, where pull-to-refresh or page zoom
	// would drop or disrupt the call. Before joining, the same fixed canvas shows in the page margins and must scroll.
	const element = props.canvas.element;
	element.classList.add("touch-none");
	onCleanup(() => element.classList.remove("touch-none"));

	// Badge how many others are here, counting each participant once however many tiles they share.
	const names = solid(room.remotes.names);
	const participants = createMemo(() => names().size);
	const badge = new Badge();
	createEffect(() => badge.set(participants()));

	// Clear badge when leaving the room
	onCleanup(() => badge.close());

	return (
		<AppLayout connection={room.connection}>
			{/* The canvas draws the peers, so list them for screen readers. WebKit drops a list's role without a marker. */}
			<ul class="sr-only list-disc" aria-label="Others in this hang">
				{/* Keyed by identity, so a rename updates its entry in place. */}
				<For each={[...names().keys()]}>{(identity) => <li>{names().get(identity)}</li>}</For>
			</ul>
			<CanvasBanner outage={props.canvas.outage} />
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

function Preview(props: {
	room: string;
	local: Local;
	sound: Sound;
	connection: Moq.Connection;
	state: State;
	rejoin: () => void;
}): JSX.Element {
	const status = createSelector(solid(props.connection.status));
	const stopped = solid(props.connection.error);
	const error = () => {
		const error = props.state.kind === "failed" ? props.state.error : stopped();
		return error && reason(error);
	};
	const ready = () => !!error() || (props.state.kind === "granted" && status("connected"));
	// A grant already held only needs another dial.
	const retry = () => (props.state.kind === "failed" ? props.rejoin() : props.connection.retry());

	return (
		<WebLayout>
			<div class="font-semibold mb-6 text-center text-gray-400">ready to hang?</div>

			<moq-watch-support class="text-2xl" prop:show="warning" />
			<moq-publish-support class="text-2xl" prop:show="warning" />

			{/* Join Button */}
			<div class="mb-12 flex justify-center">
				<button
					type="button"
					class="min-w-64 px-6 py-4 text-white rounded-xl font-medium transition-all transform hover:scale-105 cursor-pointer text-lg"
					classList={{
						"opacity-50 cursor-not-allowed": !ready(),
					}}
					disabled={!ready()}
					onClick={() => (error() ? retry() : Local.join.set(true))}
					style={{
						background: Gradient(),
						"text-shadow": "0 0 2px rgba(0, 0, 0, 0.8)",
					}}
				>
					<span class={`${error() ? "icon-[mdi--refresh]" : "icon-[mdi--play]"} inline mr-2`} />
					<Switch fallback="Join">
						<Match when={error()}>Retry</Match>
						<Match when={props.state.kind === "pending" || status("connecting")}>Connecting...</Match>
						<Match when={status("disconnected")}>Disconnected</Match>
					</Switch>
				</button>
			</div>
			<Show when={error()}>
				{(error) => (
					<div role="alert" class="-mt-8 mb-12 text-center text-red-400">
						Couldn't join this hang: {error()}
					</div>
				)}
			</Show>

			{/* Two Column Layout */}
			<div class="flex flex-wrap gap-6 mb-8 items-start">
				{/* Left Column: Participants List */}
				<div class="flex-1 min-w-[300px] grow space-y-6">
					<PreviewRoom connection={props.connection} />
				</div>

				{/* Right Column: Avatar/Name Preview */}
				<div class="flex-1 min-w-[300px] grow space-y-6">
					<Show when={status("connected")} fallback={<div class="text-center text-gray-400">Loading...</div>}>
						<div class="rounded-2xl border border-gray-800 p-6">
							<Profile local={props.local} sound={props.sound} />
						</div>
					</Show>
				</div>
			</div>
		</WebLayout>
	);
}

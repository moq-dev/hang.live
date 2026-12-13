import * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import { createEffect, createSelector, createSignal, Match, onCleanup, Show, Switch } from "solid-js";
import type { JSX } from "solid-js/jsx-runtime";
import * as Api from "./api";
import { Badge } from "./components/badge";
import Gradient from "./components/gradient";
import Login from "./components/login";
import Profile from "./components/profile";
import { Controls } from "./controls";
import { Join, type State } from "./join";
import AppLayout from "./layout/app";
import WebLayout from "./layout/web";
import { PreviewRoom } from "./preview";
import { Room } from "./room";
import type { Canvas } from "./room/canvas";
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

	const authenticated = solid(Api.client.authenticated);

	const join = new Join({ connection, tokens, identity: local.identity });
	onCleanup(() => join.close());
	const [attempt, setAttempt] = createSignal(0);

	// Rejoin whenever the room or sign-in changes, abandoning any request still in flight.
	createEffect(() => {
		attempt();
		const room = props.room;
		const signedIn = authenticated();
		const abort = new AbortController();
		onCleanup(() => abort.abort());

		const sign = async () => {
			// Read on every renewal, since the first join of a new guest stores its credential.
			const guest = signedIn ? undefined : Settings.account.guest.peek();
			const response = await Api.client.routes.room[":room"].join.$post(
				{ param: { room }, json: { guest } },
				{ init: { signal: abort.signal } },
			);
			// The API no longer accepts this credential, so the next attempt joins as a new guest.
			if (response.status === 401 && guest) Settings.account.guest.set(undefined);
			if (!response.ok) throw new Error(response.statusText || `HTTP ${response.status}`);
			return await response.json();
		};

		join.start(sign, abort.signal);
	});

	const state = solid(join.state);
	// Create and Favorites set `Local.join` before the grant, so the room opens only once one is held.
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
					retry={() => setAttempt((n) => n + 1)}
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
	});
	onCleanup(() => room.close());

	// Update badge count based on room participants
	const participantCount = solid(room.space.ordered);
	const badge = new Badge();

	// Watch for participant changes and update badge
	createEffect(() => {
		const count = Math.max((participantCount()?.length || 0) - 1, 0);
		badge.set(count);
	});

	// Clear badge when leaving the room
	onCleanup(() => badge.close());

	return (
		<AppLayout connection={room.connection} room={props.room}>
			<Controls name={props.room} room={room} local={props.local} canvas={props.canvas} />
		</AppLayout>
	);
}

function Preview(props: {
	room: string;
	local: Local;
	sound: Sound;
	connection: Moq.Connection;
	state: State;
	retry: () => void;
}): JSX.Element {
	const status = createSelector(solid(props.connection.status));
	const authenticated = solid(Api.client.authenticated);
	// A terminal error may carry no message, as a WebTransport session dropped during setup can.
	const error = () =>
		props.state.kind === "failed" ? props.state.error.message || "the connection failed" : undefined;
	const ready = () => props.state.kind === "failed" || (props.state.kind === "granted" && status("connected"));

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
					onClick={() => (error() ? props.retry() : Local.join.set(true))}
					style={{
						background: Gradient(),
						"text-shadow": "0 0 2px rgba(0, 0, 0, 0.8)",
					}}
				>
					<span class={`${error() ? "icon-[mdi--refresh]" : "icon-[mdi--play]"} inline mr-2`} />
					<Switch>
						<Match when={error()}>Retry</Match>
						<Match when={props.state.kind === "pending" || status("connecting")}>Connecting...</Match>
						<Match when={status("disconnected")}>Disconnected</Match>
						<Match when={authenticated()}>Join</Match>
						<Match when={!authenticated()}>Join as Guest</Match>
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
							<Show when={!authenticated()}>
								<div class="text-center text-gray-400 my-4">
									...or sign in to customize your profile
								</div>
								<Login small />
							</Show>
						</div>
					</Show>
				</div>
			</div>
		</WebLayout>
	);
}

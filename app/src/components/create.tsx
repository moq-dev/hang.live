import { useNavigate } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, Match, onCleanup, Switch } from "solid-js";
import * as Protocol from "../protocol";
import { randomRoom } from "../random";

// A form to join a room by name, or start one under a random name.
export default function Create(): JSX.Element {
	const navigate = useNavigate();
	const [roomInput, setRoomInput] = createSignal("");
	const [placeholder, setPlaceholder] = createSignal(randomRoom());

	// Regenerate placeholder periodically
	const interval = setInterval(() => {
		if (!roomInput()) {
			setPlaceholder(randomRoom());
		}
	}, 5000);
	onCleanup(() => clearInterval(interval));

	const roomName = createMemo(() => {
		const input = roomInput().trim();
		return input || placeholder();
	});

	const roomNameError = createMemo(() => {
		const name = roomInput().trim();
		if (!name) return null;

		if (!Protocol.isValidRoom(name)) {
			return Protocol.ROOM_NAME_ERROR;
		}
		return null;
	});

	const handleCreate = (e: Event) => {
		e.preventDefault();

		const name = roomName();
		if (name && Protocol.isValidRoom(name)) {
			navigate(`/@${name}`);
		}
	};

	return (
		<div class="space-y-4">
			<form onSubmit={handleCreate} class="space-y-4">
				<div class="flex flex-wrap gap-3">
					<div
						class={[
							"flex-1 basis-48 flex items-center bg-gray-900/50 border rounded-xl transition-colors text-lg overflow-hidden outline-offset-2 focus-within:outline-2 focus-within:outline-white",
							{
								"border-red-500": !!roomNameError(),
								"border-gray-600": !roomNameError() && !roomInput(),
								"border-link-hue": !roomNameError() && !!roomInput(),
							},
						]}
					>
						<span class="pl-4 text-gray-500 select-none">@</span>
						<input
							type="text"
							value={roomInput()}
							onInput={(e) => setRoomInput(e.currentTarget.value)}
							placeholder={placeholder()}
							aria-label="Room name"
							class="flex-1 px-2 py-2 bg-transparent focus:outline-none"
							autocomplete="off"
							autocorrect="off"
							autocapitalize="off"
							spellcheck="false"
						/>
					</div>
					<button
						type="submit"
						class={[
							"px-3 py-2 bg-link-hue rounded-xl font-medium transition-colors flex items-center gap-2",
							{
								"opacity-50 cursor-not-allowed": !!roomNameError(),
								"cursor-pointer": !roomNameError(),
							},
						]}
						disabled={!!roomNameError()}
					>
						<span class="icon-[mdi--play]" />
						{roomInput().trim() ? "Join" : "Start a room"}
					</button>
				</div>
			</form>

			<Switch
				fallback={
					<div class="text-gray-400 text-sm text-center">
						type a room name to join it, or start a random one
					</div>
				}
			>
				<Match when={roomNameError()}>
					{(error) => (
						<div class="mt-8 bg-red-500/10 border border-red-500 rounded-xl p-4 grid gap-2 grid-cols-[auto_1fr] items-center transition-opacity duration-300 starting:opacity-0">
							<span class="icon-[mdi--alert-circle-outline] text-red-500" />
							<span class="text-red-500 font-medium">Invalid room name</span>
							<span class="text-gray-400 text-sm col-start-2">{error()}</span>
						</div>
					)}
				</Match>
				<Match when={roomInput()}>
					<div class="mt-8 bg-[hsl(var(--link-hue),75%,40%,0.1)] border border-link-hue rounded-xl p-4 grid gap-2 grid-cols-[auto_1fr] items-center transition-opacity duration-300 starting:opacity-0">
						<span class="icon-[mdi--information-outline] text-link-hue" />
						<span class="text-link-hue font-medium">Hangs are public</span>
						<span class="text-gray-400 text-sm col-start-2">
							Anybody with this URL can join. Use something cool and unique if you want to keep strangers
							out.
						</span>
					</div>
				</Match>
			</Switch>
		</div>
	);
}

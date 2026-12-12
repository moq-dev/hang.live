import * as Moq from "@moq/net";
import * as MoqRoom from "@moq/room";
import { createEffect, For, onCleanup, type Setter, Show } from "solid-js";
import type { JSX } from "solid-js/jsx-runtime";
import * as Sanitize from "./room/sanitize";
import { solid } from "./util/solid";

// A favorite hang's card on the home page, showing who is in it and reporting how many.
export function PreviewRoomCompact(props: {
	connection: Moq.Connection;
	path?: string;
	setMemberCount: Setter<number>;
}): JSX.Element {
	const room = new MoqRoom.Room({
		origin: props.connection.origin,
		viewers: props.connection.viewers,
		prefix: props.path ? Moq.Path.from(props.path) : undefined,
	});
	onCleanup(() => room.close());

	const members = solid(room.out.remotes);
	createEffect(() => {
		props.setMemberCount(members().size);
	});

	// Only show if there are members
	return (
		<Show when={members().size > 0}>
			<div class="flex flex-wrap gap-2">
				<For each={members().values().toArray()}>
					{(member) => <Show when={member}>{(member) => <PreviewMemberCompact member={member()} />}</Show>}
				</For>
			</div>
		</Show>
	);
}

function PreviewMemberCompact(props: { member: MoqRoom.Remote }): JSX.Element {
	const info = solid(props.member.out.preview);

	return (
		<Show when={info()}>
			{(info) => (
				<div
					class="relative flex items-center gap-2 p-2 rounded-lg flex-1 hover:scale-[1.05] transition-all duration-500 bg-gray-800/30"
					style={{ "flex-basis": "calc(50% - 0.25rem)", "min-width": "140px" }}
				>
					<div class="relative">
						<Show
							when={Sanitize.peerAvatar(info().avatar)}
							fallback={<div class="w-8 h-8 bg-gray-500 rounded-lg" />}
						>
							{(avatar) => (
								<img src={avatar()} alt={info().name} class="w-8 h-8 rounded-lg object-cover" />
							)}
						</Show>
					</div>
					<div class="flex-1 min-w-0">
						<div class="text-xs font-medium text-white truncate">{info().name}</div>
						<div class="flex items-center gap-1">
							<Show when={info().audio}>
								<span class="icon-[mdi--microphone] w-3 h-3 text-green-400" />
							</Show>
							<Show when={info().video}>
								<span class="icon-[mdi--video] w-3 h-3 text-blue-400" />
							</Show>
							<Show when={info().chat || info().typing}>
								<span
									class="w-3 h-3 text-purple-400"
									classList={{
										"icon-[mdi--chat-typing] animate-pulse": info().typing,
										"icon-[mdi--chat]": !info().typing,
									}}
								/>
							</Show>
						</div>
					</div>
				</div>
			)}
		</Show>
	);
}

// The list of who is already in a room, shown before joining it.
export function PreviewRoom(props: { connection: Moq.Connection }): JSX.Element {
	const room = new MoqRoom.Room({ origin: props.connection.origin, viewers: props.connection.viewers });
	onCleanup(() => room.close());

	const members = solid(room.out.remotes);

	return (
		<div class="bg-gray-900/30 rounded-2xl p-6 border border-gray-800">
			<div class="mb-4">
				<h3 class="text-xl font-semibold">Hanging Now ({members().size})</h3>
			</div>

			<Show
				when={members().size > 0}
				fallback={
					<div class="text-center py-12">
						<h3 class="text-lg font-semibold mb-4">No one is here yet.</h3>
						<p class="text-gray-500 text-sm">be the first, you trailblazer</p>
					</div>
				}
			>
				<div class="space-y-3 max-h-80 overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-gray-600 scrollbar-track-gray-800 hover:scrollbar-thumb-gray-500">
					<For each={members().values().toArray()}>
						{(member) => <Show when={member}>{(member) => <PreviewMember member={member()} />}</Show>}
					</For>
				</div>
			</Show>
		</div>
	);
}

function PreviewMember(props: { member: MoqRoom.Remote }): JSX.Element {
	const info = solid(props.member.out.preview);
	return (
		<Show
			when={info()}
			fallback={
				<div class="flex items-center gap-4 p-4 rounded-xl bg-gray-800/30 backdrop-blur-sm">
					<div class="relative">
						<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-gray-600 to-gray-700 flex items-center justify-center animate-pulse shadow-lg">
							<div class="w-7 h-7 bg-gray-500 rounded-lg" />
						</div>
					</div>
					<div class="flex-1 min-w-0">
						<div class="h-4 bg-gray-600 rounded animate-pulse mb-1" />
						<div class="h-3 bg-gray-700 rounded animate-pulse w-2/3" />
					</div>
				</div>
			}
		>
			{(info) => (
				<div class="group relative flex items-center gap-4 p-4 m-1 rounded-xl hover:scale-[1.05] transition-all duration-500 bg-gradient-to-r from-gray-800/50 to-gray-800/30 hover:from-gray-700/50 hover:to-gray-700/30">
					<div class="relative z-10">
						<div
							class="w-12 h-12 rounded-xl overflow-hidden bg-gray-700 transition-all duration-300 shadow-lg"
							classList={{
								"ring-2 ring-blue-400/50": info().video,
								"ring-2 ring-gray-600 group-hover:ring-gray-500": !info().video,
							}}
						>
							<Show
								when={Sanitize.peerAvatar(info().avatar)}
								fallback={<div class="w-full h-full bg-gray-500 rounded-lg" />}
							>
								{(avatar) => (
									<img
										src={avatar()}
										alt={info().name}
										class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-110"
									/>
								)}
							</Show>
						</div>
					</div>
					<div class="flex-1 min-w-0 relative z-10">
						<div class="text-base font-semibold text-white truncate group-hover:text-green-100 transition-colors mb-1">
							{info().name}
						</div>
						<div class="flex items-center gap-2">
							<div
								class="relative transition-all duration-300 ease-in-out"
								classList={{
									"opacity-100 scale-100": info().audio,
									"opacity-0 scale-75 w-0 -ml-2": !info().audio,
								}}
								title="Voice enabled"
							>
								<span class="icon-[mdi--microphone] w-4 h-4 text-green-400" />
							</div>
							<div
								class="relative transition-all duration-300 ease-in-out"
								classList={{
									"opacity-100 scale-100": info().video,
									"opacity-0 scale-75 w-0 -ml-2": !info().video,
								}}
								title="Video enabled"
							>
								<span class="icon-[mdi--video] w-4 h-4 text-blue-400" />
							</div>
							<div
								class="relative transition-all duration-300 ease-in-out"
								classList={{
									"opacity-100 scale-100": info().chat || info().typing,
									"opacity-0 scale-75 w-0 -ml-2": !info().chat && !info().typing,
								}}
								title={info().typing ? "Typing" : "Chat active"}
							>
								<span
									class="w-4 h-4 text-purple-400"
									classList={{
										"icon-[mdi--chat-typing] animate-pulse": info().typing,
										"icon-[mdi--chat]": !info().typing,
									}}
								/>
							</div>
							<Show when={info().screen}>
								<div class="relative transition-all duration-300 ease-in-out" title="Screen sharing">
									<span class="icon-[mdi--monitor] w-4 h-4 text-yellow-400" />
								</div>
							</Show>
						</div>
					</div>
				</div>
			)}
		</Show>
	);
}

import * as Clock from "@moq/clock";
import { Effect, Signal } from "@moq/signals";
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import type { JSX } from "solid-js/jsx-runtime";
import * as Api from "../api";
import type { External } from "../protocol";
import type { Room } from "../room";
import { fallbackName } from "../room/name";
import * as Stream from "../stream";
import { solid } from "../util/solid";
import { wakes } from "../util/wake";
import Tooltip from "./tooltip";

type Minted = { external: External; expires: Clock.Wall };
type Choice = { path: string; label: string };

// Whether a watched catalog section lists a rendition not marked `enabled: false`, as a camera turned off leaves its last one.
function live(section: { renditions: Record<string, { enabled?: boolean }> } | undefined): boolean {
	return section !== undefined && Object.values(section.renditions).some((rendition) => rendition.enabled !== false);
}

// The tokens per room, kept past the button's unmount (the mobile Settings menu closing) so reopening shows the identity
// OBS was already given; a mint in flight is shared rather than repeated.
const minting = new Map<string, Promise<Minted>>();

async function mint(room: string): Promise<Minted> {
	// Counted from before the request, so the tokens are retired no later than the Worker's signed expiry.
	const sent = Clock.wall();
	const external = await Api.external(room);
	const expires = sent.add(Clock.Duration.secs(external.lifetime));
	// As when the host slept through the request. Fail rather than mint again, which could repeat without end.
	if (expired(expires)) throw new Error("the tokens expired before they arrived");
	return { external, expires };
}

function expired(expires: Clock.Wall): boolean {
	return expires.le(Clock.wall());
}

// The room's tokens while they last, minting new ones once they expire or a mint failed.
async function tokens(room: string): Promise<Minted> {
	const cached = minting.get(room);
	if (cached !== undefined) {
		const minted = await cached.catch(() => undefined);
		if (minted && !expired(minted.expires)) return minted;
		if (minting.get(room) !== cached) return tokens(room);
	}

	const next = mint(room);
	minting.set(room, next);
	next.catch(() => {
		if (minting.get(room) === next) minting.delete(room);
	});
	return next;
}

/** A button opening the settings and commands to stream into or out of the room from OBS or the CLI. */
export function StreamButton(props: { name: string; room: Room }): JSX.Element {
	const [open, setOpen] = createSignal(false);
	const [minted, setMinted] = createSignal<Minted | undefined>(undefined);
	const [error, setError] = createSignal<string | undefined>(undefined);
	// The broadcast picked to record, kept here so replacing expired tokens keeps it.
	const [picked, setPicked] = createSignal<string | undefined>(undefined);

	// Only the latest call may show its outcome, since an earlier one can settle after it.
	let latest = 0;
	const show = async () => {
		const call = ++latest;
		setOpen(true);
		setError(undefined);
		setMinted(undefined);
		try {
			const minted = await tokens(props.name);
			if (call === latest) setMinted(minted);
		} catch (err) {
			if (call !== latest) return;
			console.error("Failed to mint stream tokens", err);
			setError(err instanceof Error ? err.message : String(err));
		}
	};

	// Replace the tokens as they expire, so an open dialog never offers ones the relay would refuse.
	const wake = wakes();
	createEffect(() => {
		const current = minted();
		if (!open() || !current) return;
		const signals = new Effect();
		onCleanup(() => signals.close());
		signals.run((effect) => {
			// A timer may stand still while the host sleeps, so check again on each wake.
			effect.get(wake);
			if (expired(current.expires)) void show();
			else effect.timer(() => void show(), current.expires.since(Clock.wall()));
		});
	});

	// Move focus into the dialog so Escape and screen readers reach it at once, and hand it back on close.
	let dialog: HTMLDivElement | undefined;
	createEffect(() => {
		if (!open()) return;
		const previous = document.activeElement;
		dialog?.focus();
		onCleanup(() => previous instanceof HTMLElement && previous.focus());
	});

	// Keys stay in the dialog, so typing doesn't jump to the room's chat box.
	const keydown = (e: KeyboardEvent) => {
		e.stopPropagation();
		if (e.key === "Escape") setOpen(false);
	};

	return (
		<>
			<Tooltip content="Stream from OBS or the CLI" position="top">
				<button
					type="button"
					onClick={show}
					aria-label="Stream from OBS or the CLI"
					aria-haspopup="dialog"
					class="hover:bg-gray-700 transition-all cursor-pointer p-2 pointer-events-auto backdrop-blur-sm bg-transparent rounded"
				>
					<span class="icon-[mdi--video-input-antenna]" />
				</button>
			</Tooltip>

			<Show when={open()}>
				<div
					class="fixed inset-0 bg-black/60 flex items-center justify-center z-[1002] pointer-events-auto"
					onClick={() => setOpen(false)}
					onKeyDown={keydown}
					role="dialog"
					aria-modal="true"
					aria-label="Stream from OBS or the CLI"
					tabIndex={-1}
					ref={dialog}
				>
					<div
						class="max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto bg-black/90 backdrop-blur-xl rounded-xl border border-white/20 shadow-2xl p-5 text-base leading-normal"
						onClick={(e) => e.stopPropagation()}
						onKeyDown={keydown}
						role="document"
					>
						<div class="flex items-center justify-between mb-4">
							<h2 class="text-lg font-semibold">Stream from OBS or the CLI</h2>
							<button
								type="button"
								onClick={() => setOpen(false)}
								class="p-1 text-gray-400 hover:text-white cursor-pointer"
								aria-label="Close"
							>
								<span class="icon-[mdi--close]" />
							</button>
						</div>
						<Show when={error()}>
							{(error) => (
								<div role="alert" class="text-red-400">
									Couldn't create stream tokens: {error()}{" "}
									<button type="button" onClick={show} class="underline cursor-pointer">
										Retry
									</button>
								</div>
							)}
						</Show>
						<Show
							when={minted()}
							fallback={
								<Show when={!error()}>
									<div class="text-gray-400">Creating tokens...</div>
								</Show>
							}
						>
							{(minted) => (
								<Details minted={minted()} room={props.room} picked={picked()} onPick={setPicked} />
							)}
						</Show>
					</div>
				</div>
			</Show>
		</>
	);
}

function Details(props: {
	minted: Minted;
	room: Room;
	picked: string | undefined;
	onPick: (path: string) => void;
}): JSX.Element {
	const external = () => props.minted.external;
	const ingest = createMemo(() => Stream.ingest(external()));

	// Anyone on screen sending media, the local tiles included, can be recorded or restreamed.
	const signals = new Effect();
	onCleanup(() => signals.close());
	const listed = new Signal<Choice[]>([]);
	signals.run((effect) => {
		const choices: Choice[] = [];
		for (const broadcast of effect.get(props.room.space.ordered)) {
			const source = broadcast.source;
			// The game streams from outside the room, where the room's tokens can't reach it.
			if (source.role === "game" || !Stream.pasteable(broadcast.path)) continue;

			const media =
				source.role === "watch"
					? live(effect.get(source.video.catalog)) || live(effect.get(source.audio.catalog))
					: effect.get(source.video.source) !== undefined || effect.get(source.audio.source) !== undefined;
			if (!media) continue;

			// A screen share's name already ends in "(screen)".
			choices.push({ path: broadcast.path, label: effect.get(source.user.name) || fallbackName(broadcast.path) });
		}
		listed.set(choices);
	});
	const choices = solid(listed);
	// Options are keyed by path, so a refresh keeps the selected one in place.
	const paths = createMemo(() => choices().map((choice) => choice.path));
	const labels = createMemo(() => new Map(choices().map((choice) => [choice.path, choice.label])));
	const target = createMemo(() => props.picked ?? paths()[0]);
	// Pin the first broadcast shown as the pick, so it too keeps its place once it stops sending.
	createEffect(() => {
		const first = paths()[0];
		if (props.picked === undefined && first !== undefined) props.onPick(first);
	});
	// A picked broadcast that stopped sending keeps its place, so the commands never switch to someone else.
	const offline = createMemo(() => {
		const path = target();
		return path !== undefined && !paths().includes(path);
	});
	const options = createMemo(() => {
		const path = target();
		return offline() && path !== undefined ? [path, ...paths()] : paths();
	});

	return (
		<div class="flex flex-col gap-5">
			<section class="flex flex-col gap-2">
				<h3 class="font-semibold">Stream in</h3>
				<p class="text-sm text-gray-400">
					In OBS's MoQ dock or moq-studio, enter this relay URL and broadcast. Your stream joins the hang as
					its own tile.
				</p>
				<Copy label="Relay URL" value={Stream.url(external().relay, external().publish)} />
				<Copy label="Broadcast" value={Stream.broadcast(external())} />
				<Copy
					label="From any RTMP encoder: run this, then stream to rtmp://127.0.0.1:1935/live/hang"
					value={ingest().rtmp}
				/>
				<Copy label="From an IP camera (RTSP), through ffmpeg" value={ingest().rtsp} />
			</section>

			<section class="flex flex-col gap-2">
				<h3 class="font-semibold">Record or restream</h3>
				<Show when={target()} fallback={<p class="text-sm text-gray-400">Nobody is broadcasting yet.</p>}>
					{(path) => {
						const egress = createMemo(() => Stream.egress(external(), path()));
						return (
							<>
								<label class="text-sm text-gray-400 flex items-center gap-2">
									Broadcast
									<select
										class="bg-gray-900 border border-white/20 rounded px-2 py-1 text-white"
										value={path()}
										onChange={(e) => props.onPick(e.currentTarget.value)}
									>
										<For each={options()}>
											{(each) => (
												<option value={each} selected={each === path()}>
													{labels().get(each) ?? `${fallbackName(each)} (offline)`}
												</option>
											)}
										</For>
									</select>
								</label>
								<Show
									when={!offline()}
									fallback={
										<p class="text-sm text-gray-400">
											This broadcast stopped sending media; pick another or wait for it to return.
										</p>
									}
								>
									<Copy label="Serve HLS on port 8089, open to your network" value={egress().hls} />
									<Copy label="Restream over RTMP" value={egress().rtmp} />
									<Copy label="Record to MP4" value={egress().record} />
								</Show>
							</>
						);
					}}
				</Show>
			</section>

			<p class="text-sm text-gray-400">
				Install the CLI with <code>curl -fsSL https://moq.sh | sh</code>. These tokens work until{" "}
				{new Date(props.minted.expires.asUnixMillis()).toLocaleTimeString()}; anyone holding them can stream
				into or watch this hang.
			</p>
		</div>
	);
}

function Copy(props: { label: string; value: string }): JSX.Element {
	const [copied, setCopied] = createSignal<"copied" | "failed" | undefined>(undefined);
	let timer: ReturnType<typeof setTimeout> | undefined;
	onCleanup(() => clearTimeout(timer));

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(props.value);
			setCopied("copied");
		} catch (err) {
			// Denied permission or an insecure context; say so instead of claiming success.
			console.error("Failed to copy", err);
			setCopied("failed");
		}
		clearTimeout(timer);
		timer = setTimeout(() => setCopied(undefined), 2000);
	};

	return (
		<div class="flex flex-col gap-1">
			<span class="text-xs text-gray-400">{props.label}</span>
			<div class="flex items-start gap-2">
				<code class="flex-1 min-w-0 break-all bg-gray-900 rounded px-2 py-1 text-xs font-mono select-all">
					{props.value}
				</code>
				<button
					type="button"
					onClick={copy}
					class="p-1 text-gray-400 hover:text-white cursor-pointer"
					aria-label={`Copy ${props.label}`}
					title={copied() === "failed" ? "Couldn't copy, select the text instead" : "Copy"}
				>
					<span
						classList={{
							"icon-[mdi--check] text-green-400": copied() === "copied",
							"icon-[mdi--alert] text-red-400": copied() === "failed",
							"icon-[mdi--content-copy]": copied() === undefined,
						}}
					/>
				</button>
			</div>
		</div>
	);
}

import * as Clock from "@moq/clock";
import type { Source } from "@moq/publish";
import { Computed, Effect, Signal } from "@moq/signals";
import type { JSX } from "@solidjs/web";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	createUniqueId,
	Match,
	onCleanup,
	onSettled,
	Show,
	Switch,
} from "solid-js";
import { StreamButton } from "./components/stream";
import type { Room } from "./room";
import type { Canvas } from "./room/canvas";
import type { HangLocalSource, Local } from "./room/local";
import Settings, { Modal } from "./settings";
import * as Speaker from "./speaker";
import { onClickOutside, solid } from "./util/solid";

// The room's toolbar for publishing, chat, and settings, which wraps onto rows on a narrow screen.
export function Controls(props: { name: string; room: Room; local: Local; canvas: Canvas }): JSX.Element {
	return (
		// Above what floats over the tiles (`Broadcast.overlay`), which would cover an open menu.
		<div class="room-toolbar fixed bottom-0 inset-x-0 z-[901] p-2 pl-[calc(0.5rem+env(safe-area-inset-left))] pr-[calc(0.5rem+env(safe-area-inset-right))] sm:p-4 sm:pl-[calc(1rem+env(safe-area-inset-left))] sm:pr-[calc(1rem+env(safe-area-inset-right))] flex flex-wrap items-end justify-between gap-1 md:grid md:grid-cols-[1fr_auto_1fr] md:gap-4 text-shadow-lg text-xl leading-none pointer-events-none">
			<div class="flex flex-wrap items-end sm:gap-1 md:gap-2 lg:gap-4">
				<Microphone local={props.local} />
				<Camera local={props.local} />
				<Screen local={props.local} />
			</div>

			<div class="order-first basis-full flex justify-center sm:order-none sm:basis-auto">
				<Chat broadcast={props.local.camera} room={props.room} />
			</div>

			<div class="ml-auto flex flex-wrap items-end justify-end sm:gap-1 md:gap-2 lg:gap-4">
				<Inspect canvas={props.canvas} />
				<Volume />
				<StreamButton name={props.name} room={props.room} />
				<Advanced />
				<Fullscreen canvas={props.canvas} />
			</div>
		</div>
	);
}

type Kind = "Microphone" | "Camera";

// While the popover is open, keep keys on its trigger and controls out of the room's chat shortcut.
function popoverKeys(
	open: Accessor<boolean>,
	setOpen: (open: boolean) => void,
	trigger: Accessor<HTMLButtonElement | undefined>,
) {
	return (event: KeyboardEvent) => {
		if (!open()) return;
		event.stopPropagation();
		if (event.key === "Escape") {
			setOpen(false);
			trigger()?.focus();
		}
	};
}

// Briefly announces a device being plugged in or removed, returning the message or an empty string.
function deviceToast(available: () => MediaDeviceInfo[] | undefined, kind: Kind): Accessor<string> {
	const [message, setMessage] = createSignal("");
	let timer: ReturnType<typeof setTimeout> | undefined;
	onCleanup(() => clearTimeout(timer));

	createEffect(
		() => available()?.length,
		(count, previous) => {
			// Permission discovery supplies the first list. A known empty list can gain a device.
			if (count === undefined || previous === undefined || count === previous) return;
			setMessage(count > previous ? `New ${kind.toLowerCase()} detected` : `${kind} disconnected`);
			clearTimeout(timer);
			timer = setTimeout(() => setMessage(""), 5000);
		},
	);

	return message;
}

// The browser's refusal carries no error of its own once the source classifies it.
const REFUSED = new Error("Permission was refused.");

// Shown while a live capture is muted from outside the page, which only the person can undo.
const MUTED: Record<Kind, string> = {
	Microphone: "Mic muted by device or OS",
	Camera: "Camera blocked by shutter or OS",
};

/** Why a capture failed, a refused permission included, or undefined while it has not. */
export function failure(state: Source.State): Error | undefined {
	if (state.kind !== "ended") return undefined;
	switch (state.reason) {
		case "error":
			return state.error;
		case "dismissed":
			return REFUSED;
		case "stopped":
			return undefined;
	}
}

// Allow the toolbar to wrap whole controls, keeping each notice above its own buttons.
const CAPTURE = "grid grid-cols-[auto_1fr] items-start justify-items-start pointer-events-auto sm:relative";
const NOTICE = "mb-1 w-24 sm:w-32 break-words rounded border border-white/30 bg-black/90 p-2 shadow-lg";

function CaptureStatus(props: {
	kind: Kind | "Screen share";
	pending?: boolean;
	problem?: string;
	retry?: () => void;
	toast?: string;
	children?: JSX.Element;
}): JSX.Element {
	const status = createUniqueId();
	const retry = () => (props.problem ? props.retry : undefined);
	return (
		<div class="col-span-2 flex flex-col items-start text-xs leading-snug text-white">
			<span role="status" class={props.toast ? NOTICE : undefined}>
				{props.toast}
			</span>
			<span id={status} role="status" class={props.problem ? NOTICE : "sr-only"}>
				{props.problem ?? (props.pending ? `Starting ${props.kind.toLowerCase()}…` : "")}
			</span>
			<Show when={retry()}>
				{(retry) => (
					<button
						type="button"
						onClick={() => retry()()}
						class="mb-1 rounded bg-black/90 px-2 py-1 text-red-300 underline cursor-pointer"
						aria-label={`Retry ${props.kind.toLowerCase()}`}
						aria-describedby={status}
					>
						Retry
					</button>
				)}
			</Show>
			{props.children}
		</div>
	);
}

// Why a capture failed and what the person can do next.
function explain(kind: Kind, error: Error): string {
	if (error === REFUSED) return `${kind} permission was refused. Allow it in your browser's site settings.`;
	switch (error.name) {
		case "NotReadableError":
		case "AbortError":
			return `${kind} is busy or was disconnected. Close other apps using it.`;
		case "NotFoundError":
		case "OverconstrainedError":
			return `${kind} not found. Check that it is connected.`;
		default:
			return `${kind} could not start. ${error.message}`;
	}
}

// Long enough for a browser to start audio or recover from a device change without a false warning.
const SETTLE = Clock.Duration.secs(1);

/** Whether a captured microphone sends silence until the page receives a user activation. */
function suspended(local: Local): Accessor<boolean> {
	const silent = new Signal(false);
	const signals = new Effect();
	signals.run((effect) => {
		if (!effect.get(local.microphone.out.source)) return;
		let started = false;
		effect.run((effect) => {
			if (effect.get(local.camera.audio.root)) {
				started = true;
				return;
			}
			effect.timer(() => {
				if (started || !navigator.userActivation?.hasBeenActive) silent.set(true);
			}, SETTLE);
			effect.cleanup(() => silent.set(false));
		});
	});
	onCleanup(() => signals.close());
	return solid(silent);
}

// A toggle for one capture device and a menu to pick which, which retries a failed capture.
function Device(props: {
	kind: Kind;
	source: Source.Microphone | Source.Camera;
	enabled: Signal<boolean>;
	/** The saved choice of device. */
	setting: Signal<string | undefined>;
	icons: { live: string; off: string; failed: string };
	/** Whether the capture is on its way out, which outlines the toggle; its source being live by default. */
	active?: boolean;
	/** Whether the capture sends nothing, which reddens the toggle. */
	silent?: boolean;
	/** Whether the OS or hardware mutes the capture, which turns the toggle amber and says so while live. */
	muted: boolean;
	/** Whether the microphone is waiting for user activation. */
	suspended?: Accessor<boolean>;
	/** Whether to offer the menu, given the number of devices known. */
	menu: (devices: number) => boolean;
	/** Shown above the toggle while no device is connected. */
	missing: string;
	/** Drawn behind the toggle's icon. */
	meter?: JSX.Element;
	/** Drawn in the menu, above the devices. */
	extra?: JSX.Element;
}): JSX.Element {
	const { kind, source, setting } = props;
	const name = kind.toLowerCase();
	const failed = new Computed((effect) => failure(effect.get(source.out.state)));
	onCleanup(() => failed.close());

	const media = solid<unknown>(source.out.source);
	const enabled = solid(props.enabled);
	const error = solid(failed);
	const available = solid(source.device.out.available);
	// A refusal can empty the device list, so it comes first. Otherwise a known-empty list explains a capture failure
	// better than Retry.
	const state = createMemo(() =>
		!enabled()
			? "off"
			: media()
				? props.suspended?.()
					? "suspended"
					: "live"
				: error() === REFUSED
					? "failed"
					: available()?.length === 0
						? "unavailable"
						: error()
							? "failed"
							: "pending",
	);
	const muted = () => !!media() && enabled() && props.muted;
	const requested = solid(source.device.out.requested);
	const active = solid(source.device.out.active);
	const outlined = () => props.active ?? !!media();
	const toast = deviceToast(available, kind);
	const problem = () => {
		if (state() === "unavailable") return props.missing;
		const failure = state() === "failed" && error();
		return failure ? explain(kind, failure) : undefined;
	};

	const [showMenu, setShowMenu] = createSignal(false);
	// Disabling closes the menu instead of leaving it to reopen on the next enable.
	createEffect(enabled, (enabled) => {
		if (!enabled) setShowMenu(false);
	});

	let menuRef: HTMLDivElement | undefined;
	let buttonRef: HTMLButtonElement | undefined;
	const keydown = popoverKeys(showMenu, setShowMenu, () => buttonRef);
	onClickOutside(
		() => [menuRef, buttonRef],
		() => setShowMenu(false),
	);

	const select = (deviceId: string) => {
		const current = source.device.out.requested.peek() ?? source.device.out.active.peek();
		if (enabled() && deviceId === current) {
			// Selecting the current device again disables even a pending capture.
			props.enabled.set(false);
			setting.set(undefined);
		} else {
			// Prefer the device now, not once the saved setting reaches it, so capture never opens another first.
			setting.set(deviceId);
			source.device.preferred.set(deviceId);
			props.enabled.set(true);
		}
	};

	return (
		// On a narrow screen the popups hang off the whole toolbar, so they fit however far right this sits.
		<div class={CAPTURE}>
			<CaptureStatus
				kind={kind}
				pending={state() === "pending"}
				problem={problem()}
				retry={state() === "failed" ? () => source.retry() : undefined}
				toast={toast()}
			>
				<span role="status" class={muted() ? `${NOTICE} text-amber-400` : undefined}>
					{muted() ? MUTED[kind] : ""}
				</span>
				<span role="status">
					<Show when={state() === "suspended"}>
						{/* Any press on the page resumes capture. */}
						<button type="button" class={`${NOTICE} text-left cursor-pointer`}>
							Tap to activate mic
						</button>
					</Show>
				</span>
			</CaptureStatus>
			<button
				type="button"
				onClick={() => props.enabled.update((prev) => !prev)}
				role="switch"
				aria-checked={`${enabled()}`}
				aria-busy={`${state() === "pending"}`}
				data-state={state()}
				data-muted={muted() ? "true" : undefined}
				aria-label={`Toggle ${name}`}
				title={
					state() === "unavailable" ? `No ${name} found` : enabled() ? `Disable ${name}` : `Enable ${name}`
				}
				class={[
					"relative border hover:bg-gray-700 transition-all cursor-pointer p-2 backdrop-blur-sm bg-transparent rounded",
					{
						"border-amber-400 text-amber-400": muted(),
						"border-white": !muted() && outlined(),
						"border-transparent": !muted() && !outlined(),
						"text-red-500": !muted() && props.silent,
					},
				]}
			>
				{props.meter}
				<span
					class={
						state() === "pending"
							? "icon-[mdi--loading] animate-spin"
							: state() === "failed"
								? props.icons.failed
								: state() === "live"
									? props.icons.live
									: props.icons.off
					}
				/>
			</button>
			<Show when={props.menu(available()?.length ?? 0)}>
				<button
					ref={buttonRef}
					type="button"
					onClick={() => setShowMenu(!showMenu())}
					onKeyDown={keydown}
					aria-haspopup="dialog"
					class="text-xs hover:bg-white/10 transition-all cursor-pointer p-1 backdrop-blur-sm bg-transparent rounded mt-1"
					aria-label={`${kind} settings`}
					title={`${kind} settings`}
					aria-expanded={`${showMenu()}`}
				>
					<span class={showMenu() ? "icon-[mdi--chevron-up]" : "icon-[mdi--chevron-down]"} />
				</button>
			</Show>
			<Show when={showMenu()}>
				<div
					ref={menuRef}
					role="dialog"
					aria-label={`${kind} settings`}
					onKeyDown={keydown}
					class="absolute bottom-full mb-2 left-4 sm:left-0 w-80 max-w-[calc(100vw-2rem)] bg-black/90 backdrop-blur-xl rounded-xl border border-white/20 shadow-2xl p-5 z-50 flex flex-col gap-4"
				>
					<h3 class="text-white font-semibold mb-1 text-2xl underline decoration-link-hue underline-offset-2">
						{kind} Settings
					</h3>
					{props.extra}
					<div class="flex flex-col gap-1 w-full">
						<Switch>
							<Match when={available() === undefined}>
								<button
									type="button"
									onClick={() => source.device.requestPermission()}
									class="flex items-center justify-center gap-2 text-sm px-3 py-2.5 rounded-md bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
								>
									<span class="icon-[mdi--shield-check] text-base" />
									<span>Grant {kind} Permission</span>
								</button>
							</Match>
							<Match when={available()?.length === 0}>
								<div class="text-sm text-white/40 px-3 py-2">No devices found</div>
							</Match>
							<Match when={available()}>
								{(devices) => (
									<>
										{devices().map((dev: MediaDeviceInfo) => (
											<button
												type="button"
												onClick={() => select(dev.deviceId)}
												class={[
													"flex items-center gap-2 text-left text-sm px-3 py-2.5 rounded-md hover:bg-white/10 transition-colors cursor-pointer",
													{
														"bg-white/5": dev.deviceId === active(),
													},
												]}
											>
												<span
													class={[
														"text-base",
														{
															"icon-[mdi--check]": dev.deviceId === active(),
															"icon-[mdi--loading] animate-spin":
																state() === "pending" &&
																dev.deviceId === requested() &&
																dev.deviceId !== active(),
														},
													]}
													style={{
														color:
															dev.deviceId === active() || dev.deviceId === requested()
																? "hsl(var(--link-hue) 60% 60%)"
																: "transparent",
													}}
												/>
												<span>{dev.label || `${kind} ${dev.deviceId.slice(0, 8)}`}</span>
											</button>
										))}
									</>
								)}
							</Match>
						</Switch>
					</div>
				</div>
			</Show>
		</div>
	);
}

// The microphone toggle, with its level behind the icon, and a menu with its gain and device.
export function Microphone(props: { local: Local }): JSX.Element {
	const root = solid(props.local.camera.audio.root);
	const suspendedMic = suspended(props.local);
	const enabled = solid(props.local.core.microphone.enabled);
	const volume = solid(Settings.microphone.gain);
	const level = solid(props.local.camera.audio.level);
	const muted = solid(props.local.microphoneMuted);

	return (
		<Device
			kind="Microphone"
			source={props.local.microphone}
			enabled={props.local.core.microphone.enabled}
			setting={Settings.microphone.device}
			icons={{
				live: "icon-[mdi--microphone]",
				off: "icon-[mdi--microphone-off]",
				failed: "icon-[mdi--microphone-message]",
			}}
			active={!!root()}
			silent={!!root() && volume() === 0}
			muted={muted()}
			suspended={suspendedMic}
			menu={() => enabled()}
			missing="No microphone found. Connect one to be heard."
			meter={<Meter level={level()} />}
			extra={
				<>
					<div class="flex items-center gap-2">
						<span class="icon-[mdi--volume-low] text-white/80 text-sm" />
						<input
							type="range"
							min="0"
							step="0.01"
							max="2"
							value={volume()}
							onInput={(e) => Settings.microphone.gain.set(Number(e.currentTarget.value))}
							class="flex-1 min-w-0 cursor-pointer"
							aria-label="Microphone volume"
						/>
						<span class="icon-[mdi--volume-high] text-white/88 text-sm" />
						<span class="text-xs text-white/80 min-w-[2.5rem] text-right">
							{Math.round(volume() * 100)}%
						</span>
					</div>
					<div class="h-px bg-white/10" />
				</>
			}
		/>
	);
}

// The camera toggle and a menu with its device.
export function Camera(props: { local: Local }): JSX.Element {
	const muted = solid(props.local.cameraMuted);

	return (
		<Device
			kind="Camera"
			source={props.local.webcam}
			enabled={props.local.core.camera.enabled}
			setting={Settings.camera.device}
			icons={{
				live: "icon-[mdi--camera]",
				off: "icon-[mdi--camera-off]",
				failed: "icon-[mdi--camera-off-outline]",
			}}
			muted={muted()}
			// Offered while off too, so a camera can be picked before capture starts.
			menu={(devices) => devices > 1}
			missing="No camera found. Connect a webcam to turn on video."
		/>
	);
}

/** The screen-share toggle, with visible feedback when capture fails. */
export function Screen(props: { local: Local }): JSX.Element {
	const toggle = () => {
		props.local.core.screen.enabled.update((prev: boolean) => !prev);
	};
	const media = solid(props.local.screen.out.source);
	const share = solid(props.local.screen.out.state);
	const problem = () => {
		const state = share();
		return state.kind === "ended" && state.reason === "error"
			? `Screen share could not start. ${state.error.message}`
			: undefined;
	};

	// Check if getDisplayMedia is supported
	const supportsScreenShare = "mediaDevices" in navigator && "getDisplayMedia" in navigator.mediaDevices;

	return (
		<Show when={supportsScreenShare}>
			<div class={CAPTURE}>
				<CaptureStatus
					kind="Screen share"
					problem={problem()}
					retry={() => props.local.core.screen.enabled.set(true)}
				/>
				<button
					type="button"
					onClick={toggle}
					role="switch"
					aria-checked={`${!!media()}`}
					aria-label="Toggle screen sharing"
					title={media() ? "Disable screen sharing" : "Enable screen sharing"}
					class={[
						"relative border hover:bg-gray-700 transition-all cursor-pointer p-2 backdrop-blur-sm bg-transparent rounded",
						{
							"border-white": !!media(),
							"border-transparent": !media(),
						},
					]}
				>
					<span class={media() ? "icon-[mdi--monitor-screenshot]" : "icon-[mdi--monitor-off]"} />
				</button>
			</div>
		</Show>
	);
}

// Fills the button behind its icon up to `level`, from 0 to 1.
function Meter(props: { level: number }): JSX.Element {
	return (
		<div
			class="absolute bottom-0 left-0 w-full rounded"
			style={{
				top: `${Math.round(Math.max(0, 100 - props.level * 100))}%`,
				"background-color": props.level
					? `hsla(${180 + props.level * 120}, 80%, 40%, ${0.3 + props.level * 0.4})`
					: "transparent",
			}}
		/>
	);
}

function Chat(props: { broadcast: HangLocalSource; room: Room }): JSX.Element {
	const [input, setInput] = createSignal<HTMLInputElement | undefined>(undefined);
	const [message, setMessage] = createSignal("");

	// Update typing status while composing
	createEffect(
		() => message().length > 0,
		(typing) => {
			props.room.local.core.typing.set(typing);
			props.broadcast.chat.typing.active.set(typing);
		},
	);

	const keydown = (e: KeyboardEvent) => {
		if (
			e.ctrlKey ||
			e.altKey ||
			e.metaKey ||
			["Tab", "Escape"].includes(e.key) ||
			document.activeElement instanceof HTMLInputElement ||
			document.activeElement instanceof HTMLTextAreaElement ||
			document.activeElement?.getAttribute("contenteditable") !== null ||
			e.key.length !== 1 || // Filters out keys like "ArrowLeft", "Escape", etc.
			e.key === " "
		)
			return;

		if (message().length !== 0) return;
		input()?.focus();

		// NOTE: The event will now be handled by the input field.
	};

	onSettled(() => {
		window.addEventListener("keydown", keydown);
		return () => window.removeEventListener("keydown", keydown);
	});

	// The draft goes with the input, so stop showing it as being typed.
	onCleanup(() => {
		props.room.local.core.typing.set(false);
		props.broadcast.chat.typing.active.set(false);
	});

	const submit = (e: SubmitEvent) => {
		e.preventDefault();

		const m = message();
		if (!m) return;

		// Force it, so sending the same message twice replays it and restarts its expiry.
		props.broadcast.chat.message.latest.set(m, true);
		props.room.local.core.chatting.set(true);

		setMessage("");
	};

	return (
		<div class="w-48 pointer-events-auto">
			<form id="chat" onSubmit={submit}>
				<input
					type="text"
					autocomplete="off"
					placeholder="chat"
					ref={setInput}
					value={message()}
					onInput={(e) => setMessage(e.currentTarget.value)}
					aria-label="Chat message"
					tabindex={0}
					class="w-full pointer-events-auto backdrop-blur-sm bg-transparent rounded py-2 px-2 outline-offset-2 focus-visible:outline-2 focus-visible:outline-white text-center placeholder:text-center"
				/>
			</form>
		</div>
	);
}

function Volume(): JSX.Element {
	const toggle = () => {
		Settings.audio.enabled.update((prev) => !prev);
	};

	const enabled = solid(Settings.audio.enabled);
	const volume = solid(Settings.audio.volume);

	return (
		<fieldset class="group flex justify-center pointer-events-auto sm:relative" aria-label="Volume controls">
			<button
				type="button"
				onClick={toggle}
				role="switch"
				aria-checked={`${enabled()}`}
				aria-label="Toggle mute"
				title={enabled() ? "Disable audio" : "Enable audio"}
				class={[
					"hover:bg-gray-700 transition-all cursor-pointer p-2 backdrop-blur-sm bg-transparent rounded",
					{ "text-red-500": !enabled() },
				]}
			>
				<span class={!enabled() ? "icon-[mdi--volume-mute]" : "icon-[mdi--volume-high]"} />
			</button>
			{/* Use :hover even for touch browsers that emulate it on tap without focusing the button.
			Reveal immediately on focus so Tab can reach the slider before the next frame.
			On a narrow screen it hangs off the whole toolbar like the menus, clear of the chat in between. */}
			<input
				type="range"
				min={Speaker.VOLUME_RANGE.min}
				step={Speaker.VOLUME_RANGE.step}
				max={Speaker.VOLUME_RANGE.max}
				value={enabled() ? volume() : 0}
				onInput={(e) => Settings.audio.setVolume(Number(e.currentTarget.value))}
				class="absolute bottom-full z-50 cursor-pointer backdrop-blur-sm bg-transparent rounded py-1 px-2 outline-offset-2 focus-visible:outline-2 focus-visible:outline-white invisible opacity-0 transition-[opacity,visibility] duration-300 group-[:hover]:visible group-[:hover]:opacity-100 group-focus-within:visible group-focus-within:opacity-100 group-focus-within:transition-none"
				aria-label="Output Volume"
				style={{
					"writing-mode": "vertical-rl",
					direction: "rtl",
				}}
			/>
		</fieldset>
	);
}

// Temporarily disabled - Caption generation disabled
// function ClosedCaptions(): JSX.Element {
// 	const toggle = () => {
// 		Settings.renderCaptions.update((prev) => !prev);
// 	};

// 	const enabled = solid(Settings.renderCaptions);

// 	return (
// 		<Tooltip content={enabled() ? "Disable closed captions" : "Enable closed captions"} position="top">
// 			<button
// 				type="button"
// 				onClick={toggle}
// 				role="switch"
// 				aria-checked={enabled()}
// 				aria-label="Toggle closed captions"
// 				class="hover:bg-gray-700 transition-all cursor-pointer p-2 pointer-events-auto backdrop-blur-sm bg-transparent rounded"
// 			>
// 				{enabled() ? <IconClosedCaption /> : <IconClosedCaptionDisabled />}
// 			</button>
// 		</Tooltip>
// 	);
// }

// Toggles the MoQ telemetry overlay: live tracks, renditions, simulcast switches, and the connection's PROBE.
function Inspect(props: { canvas: Canvas }): JSX.Element {
	const enabled = solid(Settings.debug.tracks);
	const viewport = solid(props.canvas.viewport);
	return (
		<button
			type="button"
			role="switch"
			aria-checked={`${enabled()}`}
			aria-label="Inspect MoQ"
			title={enabled() ? "Hide MoQ telemetry" : "Show live MoQ tracks and simulcast switches"}
			onClick={() => Settings.debug.tracks.update((prev) => !prev)}
			class={[
				"flex items-center gap-2 border hover:bg-gray-700 transition-all cursor-pointer p-2 pointer-events-auto backdrop-blur-sm bg-transparent rounded text-base",
				{
					"border-link-hue text-link-hue": enabled(),
					"border-white/30": !enabled(),
				},
			]}
		>
			<span class="icon-[mdi--magnify-scan] text-xl" />
			{/* Apply the mobile breakpoint to the width between the safe-area insets. */}
			<span class={viewport().x < 1024 ? "sr-only" : undefined}>Inspect MoQ</span>
		</button>
	);
}

function Advanced(): JSX.Element {
	const [showSettings, setShowSettings] = createSignal(false);
	const [button, setButton] = createSignal<HTMLButtonElement | undefined>(undefined);
	const [modal, setModal] = createSignal<HTMLDivElement | undefined>(undefined);
	const keydown = popoverKeys(showSettings, setShowSettings, button);

	// Reposition on show
	const toggle = () => {
		setShowSettings((prev) => !prev);
	};

	// Hide if clicked outside
	onClickOutside(
		() => [button(), modal()],
		() => setShowSettings(false),
	);

	return (
		<>
			<button
				type="button"
				onClick={toggle}
				onKeyDown={keydown}
				ref={setButton}
				aria-label="Settings"
				title="Settings"
				aria-expanded={`${showSettings()}`}
				aria-haspopup="dialog"
				class="hover:bg-gray-700 transition-all cursor-pointer p-2 pointer-events-auto backdrop-blur-sm bg-transparent rounded"
			>
				<span class="icon-[mdi--cog]" />
			</button>

			<Show when={showSettings()}>
				<div
					ref={setModal}
					class="fixed z-[999] right-[calc(1rem+env(safe-area-inset-right))] bottom-[calc(4rem+env(safe-area-inset-bottom))] max-h-[calc(100dvh-4rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto pointer-events-auto"
				>
					<div
						role="dialog"
						aria-label="Advanced settings"
						onKeyDown={keydown}
						class="bg-black/90 backdrop-blur-xl rounded-xl border border-white/20 shadow-2xl p-5"
					>
						<Modal />
					</div>
				</div>
			</Show>
		</>
	);
}

/** Toggle fullscreen on browsers that can show the whole room, including controls. */
export function Fullscreen(props: { canvas: Canvas }): JSX.Element {
	if (!props.canvas.fullscreenEnabled) return null;
	const toggle = () => props.canvas.toggleFullscreen();

	const [isFullscreen, setIsFullscreen] = createSignal(false);

	onSettled(() => {
		const checkFullscreen = () => {
			setIsFullscreen(!!document.fullscreenElement);
		};
		checkFullscreen();
		document.addEventListener("fullscreenchange", checkFullscreen);
		return () => document.removeEventListener("fullscreenchange", checkFullscreen);
	});

	return (
		<button
			type="button"
			onClick={toggle}
			aria-label="Toggle fullscreen"
			title={isFullscreen() ? "Exit fullscreen" : "Enter fullscreen"}
			class="hover:bg-gray-700 transition-all cursor-pointer p-2 pointer-events-auto backdrop-blur-sm bg-transparent rounded"
		>
			<span class="icon-[mdi--fullscreen]" />
		</button>
	);
}

import * as Clock from "@moq/clock";
import type { Source } from "@moq/publish";
import { Computed, Effect, type Getter, Signal } from "@moq/signals";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSelector,
	createSignal,
	createUniqueId,
	Match,
	onCleanup,
	onMount,
	Show,
	Switch,
} from "solid-js";
import type { JSX } from "solid-js/jsx-runtime";
import { StreamButton } from "./components/stream";
import Tooltip from "./components/tooltip";
import type { Room } from "./room";
import { detach, level } from "./room/audio";
import type { Canvas } from "./room/canvas";
import type { HangLocalSource, Local } from "./room/local";
import Settings, { Modal } from "./settings";
import * as Speaker from "./speaker";
import { isMobile } from "./util/mobile";
import { onClickOutside, solid } from "./util/solid";

type MobileSection = "publish" | "settings" | null;

// The room's toolbar for publishing and settings, collapsed into sections on mobile.
export function Controls(props: { name: string; room: Room; local: Local; canvas: Canvas }): JSX.Element {
	const mobile = isMobile();
	const [expandedSection, setExpandedSection] = createSignal<MobileSection>(null);

	const toggleSection = (section: MobileSection) => {
		setExpandedSection((prev) => (prev === section ? null : section));
	};

	const collapseAll = () => {
		setExpandedSection(null);
	};

	// Check if any publish source is active
	const micActive = solid(props.local.camera.audio.root);
	const cameraActive = solid(props.local.webcam.out.source);
	const screenActive = solid(props.local.screen.out.source);
	const anySourceActive = createMemo(() => !!micActive() || !!cameraActive() || !!screenActive());

	// Close expanded sections when clicking outside (mobile only)
	let publishRef: HTMLDivElement | undefined;
	let settingsRef: HTMLDivElement | undefined;

	onClickOutside(() => {
		const expanded = expandedSection();
		return [expanded === "publish" ? publishRef : expanded === "settings" ? settingsRef : undefined];
	}, collapseAll);

	return (
		<>
			<style>
				{`
					@keyframes slideInFromLeft {
						from {
							opacity: 0;
							transform: translateX(-20px);
						}
						to {
							opacity: 1;
							transform: translateX(0);
						}
					}
					@keyframes slideInFromRight {
						from {
							opacity: 0;
							transform: translateX(20px);
						}
						to {
							opacity: 1;
							transform: translateX(0);
						}
					}
				`}
			</style>

			{/* These sit above what floats over the tiles (`Broadcast.overlay`), which would cover an open menu. */}
			{/* Left: Publish section */}
			<div
				ref={publishRef}
				class="fixed bottom-0 left-0 z-[901] flex items-end gap-4 p-4 text-shadow-lg text-xl pointer-events-auto leading-none transition-all duration-300 ease-in-out"
				style={{
					width: mobile() && expandedSection() === "publish" ? "100vw" : "fit-content",
					opacity: mobile() && expandedSection() && expandedSection() !== "publish" ? "0" : "1",
					"pointer-events":
						mobile() && expandedSection() && expandedSection() !== "publish" ? "none" : "auto",
				}}
			>
				<Show
					when={!mobile() || expandedSection() === "publish"}
					fallback={
						<Tooltip content="Publish" position="top">
							<button
								type="button"
								onClick={(e) => {
									e.stopPropagation();
									toggleSection("publish");
								}}
								class="border hover:bg-gray-700 hover:text-purple-400 transition-all cursor-pointer p-2 backdrop-blur-sm bg-transparent rounded relative"
								classList={{
									"border-white": anySourceActive(),
									"border-transparent": !anySourceActive(),
								}}
								aria-label="Open publish menu"
							>
								<Show when={micActive()}>
									<Visualize audio={props.local.camera.audio} />
								</Show>
								<span class="icon-[mdi--broadcast]" />
							</button>
						</Tooltip>
					}
				>
					<Show when={mobile() && expandedSection() === "publish"}>
						<Tooltip content="Close" position="top">
							<button
								type="button"
								onClick={(e) => {
									e.stopPropagation();
									collapseAll();
								}}
								class="border border-transparent hover:bg-gray-700 transition-all cursor-pointer p-2 backdrop-blur-sm bg-transparent rounded text-red-500"
								aria-label="Collapse publish menu"
							>
								<span class="icon-[mdi--close]" />
							</button>
						</Tooltip>
					</Show>
					<div
						class="flex flex-wrap gap-4 items-end"
						style={{
							animation:
								mobile() && expandedSection() === "publish" ? "slideInFromLeft 0.3s ease-out" : "none",
						}}
					>
						<Microphone local={props.local} />
						<Camera local={props.local} room={props.room} />
						<Screen local={props.local} room={props.room} />
					</div>
				</Show>
			</div>

			{/* Center: Chat */}
			<div
				class="fixed bottom-0 left-1/2 z-[900] -translate-x-1/2 p-4 text-shadow-lg text-xl pointer-events-auto leading-none transition-all duration-300 ease-in-out flex items-end"
				style={{
					opacity: mobile() && expandedSection() ? "0" : "1",
					"pointer-events": mobile() && expandedSection() ? "none" : "auto",
				}}
			>
				<Chat broadcast={props.local.camera} room={props.room} />
			</div>

			{/* Right: Settings section */}
			<div
				ref={settingsRef}
				class="fixed bottom-0 right-0 z-[901] flex items-end gap-4 p-4 text-shadow-lg text-xl pointer-events-auto leading-none transition-all duration-300 ease-in-out"
				style={{
					width: mobile() && expandedSection() === "settings" ? "100vw" : "fit-content",
					"justify-content": mobile() && expandedSection() === "settings" ? "flex-end" : "flex-start",
					opacity: mobile() && expandedSection() && expandedSection() !== "settings" ? "0" : "1",
					"pointer-events":
						mobile() && expandedSection() && expandedSection() !== "settings" ? "none" : "auto",
				}}
			>
				<Show
					when={!mobile() || expandedSection() === "settings"}
					fallback={
						<Tooltip content="Settings" position="top">
							<button
								type="button"
								onClick={(e) => {
									e.stopPropagation();
									toggleSection("settings");
								}}
								class="border border-transparent hover:bg-gray-700 transition-all cursor-pointer p-2 backdrop-blur-sm bg-transparent rounded"
								aria-label="Open settings menu"
							>
								<span class="icon-[mdi--cog]" />
							</button>
						</Tooltip>
					}
				>
					<div
						class="flex flex-wrap justify-end min-w-0 gap-4 items-end"
						style={{
							animation:
								mobile() && expandedSection() === "settings"
									? "slideInFromRight 0.3s ease-out"
									: "none",
						}}
					>
						<Inspect />
						<Volume />
						<StreamButton name={props.name} room={props.room} />
						<Advanced />
						<Fullscreen canvas={props.canvas} />
					</div>
					<Show when={mobile() && expandedSection() === "settings"}>
						<Tooltip content="Close" position="top">
							<button
								type="button"
								onClick={(e) => {
									e.stopPropagation();
									collapseAll();
								}}
								class="border border-transparent hover:bg-gray-700 transition-all cursor-pointer p-2 backdrop-blur-sm bg-transparent rounded text-red-500"
								aria-label="Collapse settings menu"
							>
								<span class="icon-[mdi--close]" />
							</button>
						</Tooltip>
					</Show>
				</Show>
			</div>
		</>
	);
}

// Briefly announces a device being plugged in or removed, returning the message or an empty string.
function deviceToast(available: () => MediaDeviceInfo[] | undefined, kind: "Microphone" | "Camera"): Accessor<string> {
	const [message, setMessage] = createSignal("");
	let timer: ReturnType<typeof setTimeout> | undefined;
	onCleanup(() => clearTimeout(timer));

	// Unknown until permission is granted, when the devices listed were there all along.
	let previous = available()?.length;
	createEffect(() => {
		const count = available()?.length;
		if (count !== undefined && previous !== undefined && count !== previous) {
			setMessage(count > previous ? `New ${kind.toLowerCase()} detected` : `${kind} disconnected`);
			clearTimeout(timer);
			timer = setTimeout(() => setMessage(""), 5000);
		}
		previous = count;
	});

	return message;
}

// The browser's refusal carries no error of its own once the source classifies it.
const REFUSED = new Error("Permission was refused.");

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

// The device a capture uses: the one asked for, or whichever the browser chose.
function current(device: Local["microphone"]["device"] | Local["webcam"]["device"]): string | undefined {
	return device.out.requested.peek() ?? device.out.active.peek();
}

// Why a camera or microphone failed and what to do about it.
function explain(kind: "Camera" | "Microphone", error: Error): string {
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

// Long enough for audio the browser allows to start, or to come back from a change of sample rate, without a tap.
const SETTLE = Clock.Duration.secs(1);

/**
 * Whether the microphone is captured but sends nothing until a tap: the page had none yet, or something such as a
 * phone call interrupted the audio.
 */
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
				// Once the page was pressed, audio that has yet to start is only slow, as on a busy machine.
				if (started || !navigator.userActivation?.hasBeenActive) silent.set(true);
			}, SETTLE);
			effect.cleanup(() => silent.set(false));
		});
	});
	onCleanup(() => signals.close());
	return solid(silent);
}

// Lays out a capture's buttons in a row beneath its notice, which widens the toolbar rather than cover the next one's.
const CAPTURE = "grid grid-cols-[auto_1fr] items-start justify-items-start pointer-events-auto relative";

// Narrow enough on a phone for the microphone, the camera, and their buttons to share a row.
const NOTICE = "mb-1 w-24 sm:w-32 break-words rounded border border-white/30 bg-black/90 p-2 shadow-lg";

// What a capture has to say above its buttons, in words a touch screen shows too.
function CaptureStatus(props: {
	name: string;
	pending?: boolean;
	/** Why there is no capture, if something is wrong. */
	problem: string | undefined;
	/** Offered beside the problem. */
	retry?: () => void;
	/** A passing remark about the devices. */
	toast?: string;
	children?: JSX.Element;
}): JSX.Element {
	const status = createUniqueId();
	const retry = () => (props.problem ? props.retry : undefined);
	return (
		<div class="col-span-2 flex flex-col items-start text-xs leading-snug text-white">
			{/* Both stay mounted while empty, since a screen reader only announces changes to a region it knows. */}
			<span role="status" classList={{ [NOTICE]: !!props.toast }}>
				{props.toast}
			</span>
			<span id={status} role="status" classList={{ [NOTICE]: !!props.problem, "sr-only": !props.problem }}>
				{props.problem ?? (props.pending ? `Starting ${props.name}…` : "")}
			</span>
			<Show when={retry()}>
				{(retry) => (
					<button
						type="button"
						onClick={() => retry()()}
						class="mb-1 rounded bg-black/90 px-2 py-1 text-red-300 underline cursor-pointer"
						aria-label={`Retry ${props.name}`}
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

// The microphone toggle and device picker, which retries a failed capture.
export function Microphone(props: { local: Local }): JSX.Element {
	const failed = new Computed((effect) => failure(effect.get(props.local.microphone.out.state)));
	onCleanup(() => failed.close());
	const toggle = () => {
		props.local.core.microphone.enabled.update((prev: boolean) => !prev);
	};
	const root = solid(props.local.camera.audio.root);
	const source = solid(props.local.microphone.out.source);
	const error = solid(failed);
	const silent = suspended(props.local);

	const [showMenu, setShowMenu] = createSignal(false);
	const volume = solid(Settings.microphone.gain);

	// Use device signals from the Device API
	const device = props.local.microphone.device;
	const enabled = solid(props.local.core.microphone.enabled);
	const available = solid(device.out.available);
	// A known-empty device list explains a capture failure better than Retry.
	const state = createMemo(() =>
		!enabled()
			? "off"
			: source()
				? silent()
					? "suspended"
					: "live"
				: available()?.length === 0
					? "unavailable"
					: error()
						? "failed"
						: "pending",
	);
	const requested = createSelector(solid(device.out.requested));
	const active = createSelector(solid(device.out.active));

	const toast = deviceToast(available, "Microphone");
	const problem = () => {
		if (state() === "unavailable") return "No microphone found. Connect one to be heard.";
		const failure = state() === "failed" && error();
		return failure ? explain("Microphone", failure) : undefined;
	};

	// Disabling closes the menu instead of leaving it to reopen on the next enable.
	createEffect(() => {
		if (!enabled()) setShowMenu(false);
	});

	// Close menu when clicking outside
	let menuRef: HTMLDivElement | undefined;
	let buttonRef: HTMLButtonElement | undefined;

	onClickOutside(
		() => [menuRef, buttonRef],
		() => setShowMenu(false),
	);

	// Request permissions
	const requestPermissions = () => {
		device.requestPermission();
	};

	// Handle device selection
	const selectDevice = (deviceId: string) => {
		if (enabled() && deviceId === current(device)) {
			// Selecting the current device again disables even a pending capture.
			props.local.core.microphone.enabled.set(false);
			Settings.microphone.device.set(undefined);
		} else {
			// Prefer the device now, not once the saved setting reaches it, so capture never opens another first.
			Settings.microphone.device.set(deviceId);
			device.preferred.set(deviceId);
			props.local.core.microphone.enabled.set(true);
		}
	};

	return (
		<div class={CAPTURE}>
			<CaptureStatus
				name="microphone"
				pending={state() === "pending"}
				problem={problem()}
				retry={state() === "failed" ? () => props.local.microphone.retry() : undefined}
				toast={toast()}
			>
				<Show when={state() === "suspended"}>
					{/* Needs no handler, since the capture resumes on any press the page receives. */}
					<button type="button" class={`${NOTICE} text-left cursor-pointer`}>
						Tap to activate mic
					</button>
				</Show>
			</CaptureStatus>
			<Tooltip content={enabled() ? "Disable microphone" : "Enable microphone"} position="top">
				<button
					type="button"
					onClick={toggle}
					class="relative border hover:bg-gray-700 transition-all cursor-pointer p-2 backdrop-blur-sm bg-transparent rounded"
					role="switch"
					aria-checked={enabled()}
					aria-busy={state() === "pending"}
					data-state={state()}
					aria-label="Toggle microphone"
					classList={{
						"border-white": !!root(),
						"border-transparent": !root(),
						"text-red-500": root() && volume() === 0,
					}}
				>
					<Visualize audio={props.local.camera.audio} />
					<span
						class={
							state() === "pending"
								? "icon-[mdi--loading] animate-spin"
								: state() === "failed"
									? "icon-[mdi--microphone-message]"
									: state() === "live"
										? "icon-[mdi--microphone]"
										: "icon-[mdi--microphone-off]"
						}
					/>
				</button>
			</Tooltip>
			<Show when={enabled()}>
				<Tooltip content="Microphone settings" position="top">
					<button
						ref={buttonRef}
						type="button"
						onClick={() => setShowMenu(!showMenu())}
						class="text-xs hover:bg-white/10 transition-all cursor-pointer p-1 backdrop-blur-sm bg-transparent rounded mt-1"
						aria-label="Microphone settings"
						aria-expanded={showMenu()}
					>
						<span class={showMenu() ? "icon-[mdi--chevron-up]" : "icon-[mdi--chevron-down]"} />
					</button>
				</Tooltip>
			</Show>
			<Show when={enabled() && showMenu()}>
				<div
					ref={menuRef}
					class="absolute bottom-full mb-2 left-0 min-w-80 max-w-[calc(100vw-2rem)] bg-black/90 backdrop-blur-lg rounded-lg border border-white/30 shadow-2xl p-4 z-50 flex flex-col gap-4"
				>
					{/* Title */}
					<h3 class="text-white font-semibold mb-1 text-2xl underline decoration-link-hue underline-offset-2">
						Microphone Settings
					</h3>

					{/* Volume slider */}
					<div class="flex items-center gap-2 flex-grow">
						<span class="icon-[mdi--volume-low] text-white/80 text-sm" />
						<div class="flex-1 relative flex items-center">
							<input
								type="range"
								min="0"
								step="0.01"
								max="2"
								value={volume()}
								onInput={(e) => Settings.microphone.gain.set(Number(e.currentTarget.value))}
								class="w-full cursor-pointer h-1 bg-white/20 rounded-full appearance-none relative z-10 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:relative [&::-webkit-slider-thumb]:z-20"
								aria-label="Microphone volume"
								style={{
									background: `linear-gradient(to right, hsl(var(--link-hue) 60% 60%) 0%, hsl(var(--link-hue) 60% 60%) ${volume() * 50}%, rgba(255, 255, 255, 0.2) ${volume() * 50}%, rgba(255, 255, 255, 0.2) 100%)`,
									height: "4px",
								}}
							/>
						</div>
						<span class="icon-[mdi--volume-high] text-white/88 text-sm" />
						<span class="text-xs text-white/80 min-w-[2.5rem] text-right">
							{Math.round(volume() * 100)}%
						</span>
					</div>

					{/* Divider */}
					<div class="h-px bg-white/10" />

					{/* Device selection */}
					<div class="flex flex-col gap-1 w-full">
						<Switch>
							<Match when={available() === undefined}>
								<button
									type="button"
									onClick={requestPermissions}
									class="flex items-center justify-center gap-2 text-sm px-3 py-2.5 rounded-md bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
								>
									<span class="icon-[mdi--shield-check] text-base" />
									<span>Grant Microphone Permission</span>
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
												onClick={() => selectDevice(dev.deviceId)}
												class="flex items-center gap-2 text-left text-sm px-3 py-2.5 rounded-md hover:bg-white/10 transition-colors cursor-pointer"
												classList={{
													"bg-white/5": active(dev.deviceId),
												}}
											>
												<span
													class="text-base"
													classList={{
														"icon-[mdi--check]": active(dev.deviceId),
														"icon-[mdi--loading] animate-spin":
															state() === "pending" &&
															requested(dev.deviceId) &&
															!active(dev.deviceId),
													}}
													style={{
														color:
															active(dev.deviceId) || requested(dev.deviceId)
																? "hsl(var(--link-hue) 60% 60%)"
																: "transparent",
													}}
												/>
												<span>{dev.label || `Microphone ${dev.deviceId.slice(0, 8)}`}</span>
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

// The camera toggle and device picker, which retries a failed capture.
export function Camera(props: { local: Local; room?: Room }): JSX.Element {
	const failed = new Computed((effect) => failure(effect.get(props.local.webcam.out.state)));
	onCleanup(() => failed.close());
	const toggle = () => {
		props.local.core.camera.enabled.update((prev: boolean) => !prev);
	};
	const media = solid(props.local.webcam.out.source);
	const enabled = solid(props.local.core.camera.enabled);
	const error = solid(failed);

	const [showMenu, setShowMenu] = createSignal(false);

	// Use device signals from the Device API
	const device = props.local.webcam.device;
	const available = solid(device.out.available);
	const noCamera = createMemo(() => enabled() && available()?.length === 0 && !media());
	// A known-empty device list explains a capture failure better than Retry.
	const state = createMemo(() =>
		!enabled() ? "off" : media() ? "live" : noCamera() ? "unavailable" : error() ? "failed" : "pending",
	);
	const requested = createSelector(solid(device.out.requested));
	const active = createSelector(solid(device.out.active));

	const toast = deviceToast(available, "Camera");
	const problem = () => {
		if (state() === "unavailable") return "No camera found. Connect a webcam to turn on video.";
		const failure = state() === "failed" && error();
		return failure ? explain("Camera", failure) : undefined;
	};

	// Turning the camera off closes its menu.
	createEffect(() => {
		if (!enabled()) setShowMenu(false);
	});

	// Close menu when clicking outside
	let menuRef: HTMLDivElement | undefined;
	let buttonRef: HTMLButtonElement | undefined;

	onClickOutside(
		() => [menuRef, buttonRef],
		() => setShowMenu(false),
	);

	// Request permissions
	const requestPermissions = () => {
		device.requestPermission();
	};

	// Handle device selection
	const selectDevice = (deviceId: string) => {
		if (enabled() && deviceId === current(device)) {
			// Selecting the current device again disables even a pending capture.
			props.local.core.camera.enabled.set(false);
			Settings.camera.device.set(undefined);
		} else {
			// Prefer the device now, not once the saved setting reaches it, so capture never opens another first.
			Settings.camera.device.set(deviceId);
			device.preferred.set(deviceId);
			props.local.core.camera.enabled.set(true);
		}
	};

	return (
		<div class={CAPTURE}>
			<CaptureStatus
				name="camera"
				pending={state() === "pending"}
				problem={problem()}
				retry={state() === "failed" ? () => props.local.webcam.retry() : undefined}
				toast={toast()}
			/>
			<Tooltip
				content={noCamera() ? "No camera found" : enabled() ? "Disable camera" : "Enable camera"}
				position="top"
			>
				<button
					type="button"
					onClick={toggle}
					class="relative border hover:bg-gray-700 transition-all cursor-pointer p-2 backdrop-blur-sm bg-transparent rounded"
					role="switch"
					aria-checked={enabled()}
					aria-busy={state() === "pending"}
					data-state={state()}
					aria-label="Toggle camera"
					classList={{
						"border-white": !!media(),
						"border-transparent": !media(),
					}}
				>
					<span
						class={
							state() === "pending"
								? "icon-[mdi--loading] animate-spin"
								: state() === "failed"
									? "icon-[mdi--camera-off-outline]"
									: media()
										? "icon-[mdi--camera]"
										: "icon-[mdi--camera-off]"
						}
					/>
				</button>
			</Tooltip>
			{/* Shown while off too, so a camera can be picked before capture starts. */}
			<Show when={(available()?.length ?? 0) > 1}>
				<Tooltip content="Camera settings" position="top">
					<button
						ref={buttonRef}
						type="button"
						onClick={() => setShowMenu(!showMenu())}
						class="text-xs hover:bg-white/10 transition-all cursor-pointer p-1 backdrop-blur-sm bg-transparent rounded mt-1"
						aria-label="Camera settings"
						aria-expanded={showMenu()}
					>
						<span class={showMenu() ? "icon-[mdi--chevron-up]" : "icon-[mdi--chevron-down]"} />
					</button>
				</Tooltip>
			</Show>
			<Show when={showMenu()}>
				<div
					ref={menuRef}
					class="absolute bottom-full mb-2 left-0 min-w-80 max-w-[calc(100vw-2rem)] bg-black/90 backdrop-blur-xl rounded-xl border border-white/20 shadow-2xl p-5 z-50"
				>
					{/* Title */}
					<h3 class="text-white font-semibold mb-1 text-2xl underline decoration-link-hue underline-offset-2">
						Camera Settings
					</h3>

					{/* Device selection */}
					<div class="flex flex-wrap gap-4">
						<div class="flex flex-col gap-1 w-full">
							<Switch>
								<Match when={available() === undefined}>
									<button
										type="button"
										onClick={requestPermissions}
										class="flex items-center justify-center gap-2 text-sm px-3 py-2.5 rounded-md bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
									>
										<span class="icon-[mdi--shield-check] text-base" />
										<span>Grant Camera Permission</span>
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
													onClick={() => selectDevice(dev.deviceId)}
													class="flex items-center gap-2 text-left text-sm px-3 py-2.5 rounded-md hover:bg-white/10 transition-colors cursor-pointer"
													classList={{
														"bg-white/5": active(dev.deviceId),
													}}
												>
													<span
														class="text-base"
														classList={{
															"icon-[mdi--check]": active(dev.deviceId),
															"icon-[mdi--loading] animate-spin":
																state() === "pending" &&
																requested(dev.deviceId) &&
																!active(dev.deviceId),
														}}
														style={{
															color:
																active(dev.deviceId) || requested(dev.deviceId)
																	? "hsl(var(--link-hue) 60% 60%)"
																	: "transparent",
														}}
													/>
													<span>{dev.label || `Camera ${dev.deviceId.slice(0, 8)}`}</span>
												</button>
											))}
										</>
									)}
								</Match>
							</Switch>
						</div>
					</div>
				</div>
			</Show>
		</div>
	);
}

// The screen share toggle, which says why a share failed.
export function Screen(props: { local: Local; room?: Room }): JSX.Element {
	const toggle = () => {
		props.local.core.screen.enabled.update((prev: boolean) => !prev);
	};
	const media = solid(props.local.screen.out.source);
	const share = solid(props.local.screen.out.state);
	// Dismissing the picker or stopping the share is a choice, not a failure.
	const problem = () => {
		const state = share();
		if (state.kind !== "ended" || state.reason !== "error") return undefined;
		return `Screen share could not start. ${state.error.message}`;
	};

	// Check if getDisplayMedia is supported
	const supportsScreenShare = "mediaDevices" in navigator && "getDisplayMedia" in navigator.mediaDevices;

	return (
		<Show when={supportsScreenShare}>
			<div class={CAPTURE}>
				<CaptureStatus
					name="screen share"
					problem={problem()}
					retry={() => props.local.core.screen.enabled.set(true)}
				/>
				<Tooltip content={media() ? "Disable screen sharing" : "Enable screen sharing"} position="top">
					<button
						type="button"
						onClick={toggle}
						class="relative border hover:bg-gray-700 transition-all cursor-pointer p-2 pointer-events-auto backdrop-blur-sm bg-transparent rounded"
						role="switch"
						aria-checked={!!media()}
						aria-label="Toggle screen sharing"
						classList={{
							"border-white": !!media(),
							"border-transparent": !media(),
						}}
					>
						<span class={media() ? "icon-[mdi--monitor-screenshot]" : "icon-[mdi--monitor-off]"} />
					</button>
				</Tooltip>
			</div>
		</Show>
	);
}

// Renders a volume meter in the background of an element.
function Visualize(props: { audio: { root: Getter<AudioNode | undefined> } }): JSX.Element {
	const [power, setPower] = createSignal<number | undefined>(undefined);

	const top = createMemo(() => {
		return `${Math.round(Math.max(0, 100 - (power() ?? 0) * 100))}%`;
	});

	const color = createMemo(() => {
		const p = power();
		if (!p) return "transparent";
		const hue = 180 + p * 120;
		const alpha = 0.3 + p * 0.4;
		return `hsla(${hue}, 80%, 40%, ${alpha})`;
	});

	const root = solid(props.audio.root);

	createEffect(() => {
		const node = root();
		if (!node) return;

		const analyzer = new AnalyserNode(node.context, {
			fftSize: 1024,
		});
		const data = new Uint8Array(analyzer.frequencyBinCount); // half of fftSize

		node.connect(analyzer);
		onCleanup(() => detach(node, analyzer));

		let animation: number | undefined;
		let smoothed = 0;

		const tick = () => {
			analyzer.getByteTimeDomainData(data);
			for (let i = 0; i < data.length; i++) data[i] = Math.abs(data[i] - 128);
			smoothed = level(smoothed, data);

			setPower(smoothed);
			animation = requestAnimationFrame(tick);
		};

		animation = requestAnimationFrame(tick);
		onCleanup(() => cancelAnimationFrame(animation ?? 0));
		onCleanup(() => setPower(undefined));
	});

	return (
		<div
			class="absolute bottom-0 left-0 w-full rounded"
			style={{
				top: top(),
				"background-color": color(),
			}}
		/>
	);
}

function Chat(props: { broadcast: HangLocalSource; room: Room }): JSX.Element {
	const [input, setInput] = createSignal<HTMLInputElement | undefined>(undefined);
	const [message, setMessage] = createSignal("");

	// Update typing status in preview
	createEffect(() => {
		const hasText = message().length > 0;
		props.room.local.core.typing.set(hasText);
	});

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

	onMount(() => {
		window.addEventListener("keydown", keydown);
		onCleanup(() => window.removeEventListener("keydown", keydown));
	});

	createEffect(() => {
		const typing = message().length > 0;
		props.broadcast.chat.typing.active.set(typing);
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
		<div class="flex items-center gap-2 flex-1 min-w-48 relative">
			<form id="chat" onSubmit={submit} class="flex-1">
				<input
					type="text"
					autocomplete="off"
					placeholder="chat"
					ref={setInput}
					value={message()}
					onInput={(e) => setMessage(e.currentTarget.value)}
					aria-label="Chat message"
					tabIndex={0}
					class="w-full pointer-events-auto backdrop-blur-sm bg-transparent rounded py-2 px-2 outline-none text-center placeholder:text-center"
				/>
			</form>
		</div>
	);
}

function Volume(): JSX.Element {
	const [showSlider, setShowSlider] = createSignal(false);

	const toggle = () => {
		Settings.audio.enabled.update((prev) => !prev);
	};

	const enabled = solid(Settings.audio.enabled);
	const volume = solid(Settings.audio.volume);
	const opacity = Opacity(() => showSlider());

	return (
		<Tooltip content={enabled() ? "Disable audio" : "Enable audio"} position="top">
			<fieldset
				class="flex flex-col-reverse pointer-events-auto"
				aria-label="Volume controls"
				onMouseEnter={() => setShowSlider(true)}
				onMouseLeave={() => setShowSlider(false)}
				onFocusIn={() => setShowSlider(true)}
				onFocusOut={() => setShowSlider(false)}
			>
				<button
					type="button"
					onClick={toggle}
					role="switch"
					aria-checked={enabled()}
					aria-label="Toggle mute"
					class="hover:bg-gray-700 transition-all cursor-pointer p-2 backdrop-blur-sm bg-transparent rounded"
					classList={{ "text-red-500": !enabled() }}
				>
					<span class={!enabled() ? "icon-[mdi--volume-mute]" : "icon-[mdi--volume-high]"} />
				</button>
				<Show when={opacity() > 0}>
					<input
						type="range"
						min={Speaker.VOLUME_RANGE.min}
						step={Speaker.VOLUME_RANGE.step}
						max={Speaker.VOLUME_RANGE.max}
						value={enabled() ? volume() : 0}
						onInput={(e) => Settings.audio.setVolume(Number(e.currentTarget.value))}
						class="cursor-pointer backdrop-blur-sm bg-transparent rounded py-1 px-2 outline-none"
						aria-label="Output Volume"
						style={{
							"writing-mode": "vertical-rl",
							direction: "rtl",
							opacity: opacity(),
						}}
					/>
				</Show>
			</fieldset>
		</Tooltip>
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
function Inspect(): JSX.Element {
	const enabled = solid(Settings.debug.tracks);
	// Phones keep only the icon so the expanded toolbar fits.
	const mobile = isMobile();
	return (
		<Tooltip
			content={enabled() ? "Hide MoQ telemetry" : "Show live MoQ tracks and simulcast switches"}
			position="top"
		>
			<button
				type="button"
				role="switch"
				aria-checked={enabled()}
				aria-label="Inspect MoQ"
				onClick={() => Settings.debug.tracks.update((prev) => !prev)}
				class="flex items-center gap-2 border hover:bg-gray-700 transition-all cursor-pointer p-2 pointer-events-auto backdrop-blur-sm bg-transparent rounded text-base"
				classList={{
					"border-link-hue text-link-hue": enabled(),
					"border-white/30": !enabled(),
				}}
			>
				<span class="icon-[mdi--magnify-scan] text-xl" />
				<span class={mobile() ? "sr-only" : undefined}>Inspect MoQ</span>
			</button>
		</Tooltip>
	);
}

function Advanced(): JSX.Element {
	const [showSettings, setShowSettings] = createSignal(false);
	const [button, setButton] = createSignal<HTMLButtonElement | undefined>(undefined);
	const [modal, setModal] = createSignal<HTMLDivElement | undefined>(undefined);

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
			<Tooltip content="Settings" position="top">
				<button
					type="button"
					onClick={toggle}
					ref={setButton}
					aria-label="Settings"
					aria-expanded={showSettings()}
					aria-haspopup="dialog"
					class="hover:bg-gray-700 transition-all cursor-pointer p-2 pointer-events-auto backdrop-blur-sm bg-transparent rounded"
				>
					<span class="icon-[mdi--cog]" />
				</button>
			</Tooltip>

			<Show when={showSettings()}>
				<div ref={setModal} class="fixed z-[999] right-4 bottom-16 pointer-events-auto">
					<div class="bg-black/90 backdrop-blur-xl rounded-xl border border-white/20 shadow-2xl p-5">
						<Modal />
					</div>
				</div>
			</Show>
		</>
	);
}

function Fullscreen(props: { canvas: Canvas }): JSX.Element {
	const toggle = () => props.canvas.toggleFullscreen();

	const [isFullscreen, setIsFullscreen] = createSignal(false);

	onMount(() => {
		const checkFullscreen = () => {
			setIsFullscreen(!!document.fullscreenElement);
		};
		checkFullscreen();
		document.addEventListener("fullscreenchange", checkFullscreen);
		onCleanup(() => document.removeEventListener("fullscreenchange", checkFullscreen));
	});

	return (
		<Tooltip content={isFullscreen() ? "Exit fullscreen" : "Enter fullscreen"} position="top">
			<button
				type="button"
				onClick={toggle}
				aria-label="Toggle fullscreen"
				class="hover:bg-gray-700 transition-all cursor-pointer p-2 pointer-events-auto backdrop-blur-sm bg-transparent rounded"
			>
				<span class="icon-[mdi--fullscreen]" />
			</button>
		</Tooltip>
	);
}

// A function that transitions between 0 and 1 based on the input function.
function Opacity(fn: () => boolean): Accessor<number> {
	let animation: number | undefined;

	const [opacity, setOpacity] = createSignal(0);

	const updateOpacity = () => {
		if (fn()) {
			setOpacity((prev) => Math.min(1, prev + 0.1));
		} else {
			setOpacity((prev) => Math.max(0, prev - 0.025));
		}

		// Only animate if we're not at 0 or 1.
		if (opacity() !== 0 && opacity() !== 1) {
			animation = requestAnimationFrame(updateOpacity);
		} else {
			animation = undefined;
		}
	};

	// Request an animation frame when the function changes.
	createEffect(() => {
		fn();
		if (animation) {
			cancelAnimationFrame(animation);
		}
		animation = requestAnimationFrame(updateOpacity);
	});

	onCleanup(() => {
		if (animation) {
			cancelAnimationFrame(animation);
		}
	});

	return opacity;
}

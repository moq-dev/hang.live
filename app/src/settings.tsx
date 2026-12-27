import { Effect, Signal } from "@moq/signals";
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { randomAvatar, randomName } from "./random";
import * as Sanitize from "./room/sanitize";
import * as Speaker from "./speaker";
import { createSafeStorage } from "./storage";
import { solid } from "./util/solid";

const effect = new Effect();
const storage = createSafeStorage();

/** The pixel ratios offered by Settings for a display with device pixel ratio `dpr`. */
export function pixelRatioOptions(dpr: number): number[] {
	const options = [0.5];
	if (!Number.isFinite(dpr)) return options;
	for (let ratio = 1; ratio <= dpr; ratio *= 2) options.push(ratio);
	return options;
}

/** The automatic render scale for a display and pointer type. */
export function defaultScale(dpr: number, coarse: boolean): number {
	return pixelRatioOptions(Math.min(dpr, coarse ? 1 : 2)).at(-1) ?? 0.5;
}

// A display change can make a saved choice unavailable. Keep it for when that display returns.
function renderScale() {
	const key = "settings.render.pixelRatio";
	const dpr = window.devicePixelRatio;
	const stored = Number(storage.getItem(key));
	const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
	const scale = new Signal(pixelRatioOptions(dpr).includes(stored) ? stored : defaultScale(dpr, coarse));
	// Unlike watch, subscribe skips the initial value so an automatic default never becomes a preference.
	effect.cleanup(scale.subscribe((ratio) => storage.setItem(key, String(ratio))));
	return scale;
}

// A setting loaded from `key` with `parse`, and stored again whenever it changes; unset or empty removes it.
function persisted<T extends string | number | boolean | undefined>(
	key: string,
	parse: (stored: string | null) => T,
): Signal<T> {
	const signal = new Signal(parse(storage.getItem(key)));
	effect.watch(signal, (value) => {
		if (value === undefined || value === "") storage.removeItem(key);
		else storage.setItem(key, value.toString());
	});
	return signal;
}

// Sign-in and guest credentials from builds with accounts, which nothing reads any more.
for (const key of ["settings.oauth.token", "settings.oauth.verifier", "settings.account.guest"]) {
	storage.removeItem(key);
}

// Camera and microphone capture must be explicitly enabled in every room session, so old persisted choices no
// longer take effect.
for (const key of ["settings.camera.enabled", "settings.microphone.enabled"]) {
	storage.removeItem(key);
}

// Without WebGPU, captions can't be transcribed here, so capture stays off and the stored choice is dropped.
if (!supportsWebGPU()) storage.removeItem("settings.captions.capture");

// This key was written automatically, so it can contain a raw device pixel ratio that is not one of the choices.
storage.removeItem("settings.render.scale");

const Settings = {
	draggable: persisted("settings.draggable", (stored) => stored !== "false"),

	audio: Speaker.load(storage, effect),

	captions: {
		render: persisted("settings.captions.render", (stored) => stored !== "false"),
		capture: supportsWebGPU()
			? persisted("settings.captions.capture", (stored) => stored !== "false")
			: new Signal(false),
	},

	// Capture switches are session-local. Device choices persist across sessions.
	microphone: {
		enabled: new Signal(false),
		// Gain from the microphone's 0-200% slider; anything else, NaN included, resets to unity.
		gain: persisted("settings.microphone.gain", (stored) => {
			const gain = Number.parseFloat(stored ?? "1");
			return Speaker.validVolume(gain) ? gain : 1;
		}),
		device: persisted("settings.microphone.device", (stored) => stored ?? undefined),
	},
	camera: {
		enabled: new Signal(false),
		device: persisted("settings.camera.device", (stored) => stored ?? undefined),
	},

	// The guest profile others see.
	account: {
		name: persisted<string | undefined>("settings.account.name", (stored) => stored ?? randomName()),
		// An uploaded or provider avatar from a build with accounts is one peers no longer load, so it becomes a bundled one.
		avatar: persisted<string | undefined>("settings.account.avatar", (stored) =>
			stored && Sanitize.avatar(stored, location.href) ? stored : randomAvatar(),
		),
	},

	// Rendering settings
	render: {
		// The canvas's pixels per CSS pixel, at most the display's own.
		scale: renderScale(),
	},

	// Whether the room shows the Inspect MoQ telemetry overlay.
	debug: {
		tracks: persisted("settings.debug.tracks", (stored) => stored === "true"),
	},
};

// The user's settings, persisted in localStorage.
export default Settings;

// The settings dialog.
export function Modal(): JSX.Element {
	const draggable = solid(Settings.draggable);
	const devicePixelRatio = solid(Settings.render.scale);
	const name = solid(Settings.account.name);
	const avatar = solid(Settings.account.avatar);
	const pixelRatios = pixelRatioOptions(window.devicePixelRatio);

	const rerollAvatar = () => {
		const current = Settings.account.avatar.peek();
		let next: string;
		do next = randomAvatar();
		while (next === current);
		Settings.account.avatar.set(next);
	};

	const rerollName = () => {
		const current = Settings.account.name.peek();
		let next: string;
		do next = randomName();
		while (next === current);
		Settings.account.name.set(next);
	};

	return (
		<div class="flex flex-col gap-5">
			{/* Title */}
			<h3 class="text-white font-semibold mb-1 text-2xl underline decoration-link-hue underline-offset-2">
				Advanced Settings
			</h3>
			{/* Guest profile */}
			<div class="flex flex-wrap gap-4 items-center">
				<div class="flex items-center justify-center w-8 h-8 rounded-lg bg-white/5 flex-shrink-0 self-start">
					<span class="icon-[mdi--account] text-lg text-white/70" />
				</div>
				<div class="flex flex-col gap-0.5 flex-grow min-w-32">
					<span class="text-white/90 font-medium">Your profile</span>
					<span class="text-xs text-white/50 truncate">{name() ?? "Guest"}</span>
				</div>
				<ShowAvatar src={avatar()} />
				<button
					type="button"
					class="px-2 py-1.5 rounded-md text-xs text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
					onClick={rerollAvatar}
					aria-label="Randomize avatar"
				>
					<span class="icon-[mdi--dice-multiple]" /> Avatar
				</button>
				<button
					type="button"
					class="px-2 py-1.5 rounded-md text-xs text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
					onClick={rerollName}
					aria-label="Randomize name"
				>
					<span class="icon-[mdi--dice-multiple]" /> Name
				</button>
			</div>
			<div class="h-px bg-white/10" />
			{/* Device Pixel Ratio */}
			<div class="flex flex-wrap gap-4">
				<div class="flex items-center justify-center w-8 h-8 rounded-lg bg-white/5 flex-shrink-0 self-start">
					<span class="icon-[mdi--monitor-screenshot] text-lg text-white/70" />
				</div>
				<div class="flex flex-col gap-0.5 flex-grow">
					<span class="text-white/90 font-medium">Pixel Ratio</span>
					<span class="text-xs text-white/50">Increase for better quality, but worse performance.</span>
				</div>
				<div class="inline-flex rounded-lg bg-white/8 p-1">
					{pixelRatios.map((ratio) => (
						<button
							type="button"
							aria-pressed={devicePixelRatio() === ratio ? "true" : "false"}
							class={[
								"px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer",
								{
									"bg-blue-500 text-white shadow-sm": devicePixelRatio() === ratio,
									"text-white/60 hover:text-white/80 hover:bg-white/5": devicePixelRatio() !== ratio,
								},
							]}
							onClick={() => Settings.render.scale.set(ratio, true)}
						>
							{ratio}x
						</button>
					))}
				</div>
			</div>
			<div class="h-px bg-white/10" />
			<div class="flex flex-wrap gap-4">
				<div class="flex items-center justify-center w-8 h-8 rounded-lg bg-white/5 flex-shrink-0 self-start">
					<span class="icon-[mdi--cursor-move] text-lg text-white/70" />
				</div>
				<div class="flex flex-col gap-0.5 flex-grow">
					<span class="text-white/90 font-medium">Remote Control</span>
					<span class="text-xs text-white/50">Allow others to drag/resize your camera</span>
				</div>
				<input
					type="checkbox"
					aria-label="Remote Control"
					checked={draggable()}
					onChange={() => Settings.draggable.update((p) => !p)}
					class="cursor-pointer accent-blue-500 group-hover:accent-blue-400 transition-colors w-18"
				/>
			</div>
		</div>
	);
}

function ShowAvatar(props: { src: string | undefined }): JSX.Element {
	return (
		<div class="w-8 h-8 rounded-lg overflow-hidden bg-white/10 flex-shrink-0" title="Current avatar">
			<Show when={props.src} fallback={<span class="icon-[mdi--account] text-white/50" />}>
				{(src) => <img src={src()} alt="Current avatar" class="w-full h-full object-cover" />}
			</Show>
		</div>
	);
}

function supportsWebGPU() {
	return !!navigator.gpu;
}

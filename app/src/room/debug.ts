import { Duration, Instant, now } from "@moq/clock";
import type { Health } from "@moq/hang";
import type * as Moq from "@moq/net";
import { Effect, type Getter, Signal } from "@moq/signals";
import { formatBitrate, formatFps, formatMillis, graph } from "@moq/ui";
import * as DOM from "@moq/ui/dom";
import Settings from "../settings";
import type { Broadcast } from "./broadcast";
import { counters, datagrams, diagnostics, type Link, latency, type Tile } from "./diagnostics";
import type { Game } from "./game";
import { cause, evidence, grade, sent } from "./health";
import type { HangLocalSource } from "./local";
import { fallbackName } from "./name";
import type { WatchBroadcast } from "./watch";

// How often the HUD samples counters into its sparklines, matching MoQ's own stats overlays.
const POLL = Duration.millis(250);

// How long a simulcast switch stays highlighted.
const SWITCH = Duration.secs(3);

// How long the diagnostics button says what became of the last copy.
const COPIED = Duration.secs(2);

// CSS pixels the bottom panel and the column beside it leave free of the tile: both insets and a gap.
const MARGIN = 12;

// CSS pixels the game's Play button reaches past the middle of its tile, which the column stays above and the panel below.
const PLAY = 30;

// CSS pixels the evidence keeps from the window's edges.
const INSET = 8;

// Each grade reads by its mark and word as well as its color.
const GRADES: Record<Health.Verdict, { mark: string; word: string; pill: string; text: string }> = {
	healthy: { mark: "✓", word: "Healthy", pill: "bg-green-700 text-white", text: "text-green-400" },
	degraded: { mark: "!", word: "Degraded", pill: "bg-amber-400 text-black", text: "text-amber-400" },
	unhealthy: { mark: "✕", word: "Unhealthy", pill: "bg-red-700 text-white", text: "text-red-400" },
	unknown: { mark: "?", word: "Unknown", pill: "bg-gray-600 text-white", text: "text-white/60" },
};

const BOX = "px-2 py-1 rounded font-mono text-[11px] leading-snug whitespace-nowrap";
const PANEL = `bg-black/75 text-white ${BOX}`;

// @moq/ui's sparkline keeps its layout in a stylesheet made for MoQ's shadow roots, so lay it out here.
const GRAPHS =
	"flex flex-col gap-1 w-max min-w-40 [&_.graph-header]:flex [&_.graph-header]:justify-between [&_.graph-label]:text-white/50 [&_.graph-canvas]:block [&_.graph-canvas]:w-full [&_.graph-canvas]:h-6";

// Milliseconds on the monotonic clock, for turning counters into rates.
const at = () => now().since(Instant.ZERO).asMillis();

// Numbers the evidence lists, which their pills reference by ID.
let lists = 0;

function formatBytes(bytes: number): string {
	if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
	return `${(bytes / 1_000).toFixed(0)} kB`;
}

// Assigning equal text still replaces the node, which would move a screen reader's cursor off it.
function setText(el: HTMLElement, text: string) {
	if (el.textContent !== text) el.textContent = text;
}

// Leaving the canvas ends a drag, so let one pass beneath `el`, which otherwise takes the pointer.
function passDrags(effect: Effect, el: HTMLElement) {
	effect.event(window, "mousedown", (event) => {
		if (event.target instanceof Node && el.contains(event.target)) return;
		el.style.pointerEvents = "none";
	});
	// Opening a context menu can swallow the mouseup.
	const restore = () => {
		el.style.pointerEvents = "";
	};
	effect.event(window, "mouseup", restore);
	effect.event(window, "contextmenu", restore);
}

// Copy text that is still being made. The write has to start within the click, before the text is ready, or
// Safari refuses it.
async function copy(text: Promise<string>) {
	const blob = text.then((text) => new Blob([text], { type: "text/plain" }));
	await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
}

/** A rendition's catalog entry, as far as the HUD describes it. */
interface Rendition {
	codec: string;
	bitrate?: number;
	codedWidth?: number;
	codedHeight?: number;
	sampleRate?: number;
}

/** A simulcast switch between two renditions of one tile. */
interface Switch {
	from: string;
	to: string;
	/** Whether the new rendition has more pixels than the old. */
	up: boolean;
}

/**
 * The per-tile MoQ telemetry overlay shown while Inspect MoQ is on. Every tile gets a health grade that opens
 * onto its evidence. A remote tile adds each rendition with the live one ringed, simulcast switches as they
 * happen, and sparklines of its delivery beside its decoders' counters; a local tile adds what each rendition
 * has sent. The demo game's tile reads as a remote one. Nothing runs while it is off.
 */
export class Debug {
	broadcast: Broadcast;

	signals = new Effect();

	// The latest grade, while Inspect MoQ is on.
	#grade?: Getter<Health.Health>;

	constructor(broadcast: Broadcast) {
		this.broadcast = broadcast;

		this.signals.run(this.#render.bind(this));
	}

	#render(effect: Effect) {
		if (!effect.get(Settings.debug.tracks)) return;

		const source = this.broadcast.source;

		// A container, so a small tile's boxes drop the details that would spill over it.
		const root = DOM.create("div", {
			className: "@container fixed pointer-events-none select-none",
		});
		const column = DOM.create("div", {
			// Below the buttons in the corner of the game's tile.
			className: `absolute ${source.role === "game" ? "top-12" : "top-1"} right-1 max-w-full flex flex-col items-end gap-1`,
		});
		root.append(column);

		const place = this.#health(effect, source, root, column);

		const panel = source.role === "publish" ? this.#sent(effect, source) : this.#watched(effect, column, source);
		root.append(panel);

		// The panel shares the tile with the column, so drop its rows from the last until they fit beside or below
		// it, which changes with the counters and the active rendition's label.
		const rows = Array.from(panel.children) as HTMLElement[];
		const boxes = Array.from(column.children) as HTMLElement[];
		const fit = () => {
			for (const row of [...boxes, ...rows]) row.style.display = "";
			panel.style.visibility = "";
			const height = source.role === "game" ? root.clientHeight / 2 - PLAY : root.clientHeight;
			// The column likewise drops boxes, and at last its grade, to leave a small game's Play button clear.
			const covers = () => source.role === "game" && column.offsetTop + column.offsetHeight > height;
			for (const box of boxes.slice(1).reverse()) if (covers()) box.style.display = "none";
			column.style.visibility = covers() ? "hidden" : "";
			const fits = () =>
				panel.offsetHeight + MARGIN <= height &&
				panel.offsetWidth + MARGIN <= root.clientWidth &&
				(panel.offsetWidth + column.offsetWidth + MARGIN <= root.clientWidth ||
					panel.offsetHeight + column.offsetHeight + MARGIN <= root.clientHeight);
			for (const row of rows.slice(1).reverse()) {
				if (fits()) return;
				row.style.display = "none";
			}
			// Hidden rather than removed from layout, so its size is still there to measure.
			if (!fits()) panel.style.visibility = "hidden";
		};
		const resize = new ResizeObserver(fit);
		for (const el of [root, column, panel]) resize.observe(el);
		effect.cleanup(() => resize.disconnect());

		this.broadcast.overlay(effect, root, (tile) => {
			root.style.left = `${Math.round(tile.x)}px`;
			root.style.top = `${Math.round(tile.y)}px`;
			root.style.width = `${Math.round(tile.width)}px`;
			root.style.height = `${Math.round(tile.height)}px`;
			place();
		});

		DOM.render(effect, document.body, root);
	}

	// The tile's grade as a button. Hovering it, or pressing it by touch or keyboard, lists the evidence, which
	// also describes the button to a screen reader. Returns a function that keeps the open list on screen.
	#health(
		parent: Effect,
		source: WatchBroadcast | Game | HangLocalSource,
		root: HTMLElement,
		column: HTMLElement,
	): () => void {
		const health = grade(parent, source);
		this.#grade = health;
		parent.cleanup(() => {
			this.#grade = undefined;
		});

		const list = DOM.create("ul", {
			id: `health-evidence-${++lists}`,
			className: `absolute right-0 z-10 grid grid-cols-[repeat(4,auto)] gap-x-2 bg-black/90 text-white ring-1 ring-white/30 ${BOX}`,
			attributes: { role: "list" },
		});
		const owner = DOM.create("span", { className: "sr-only" });
		const mark = DOM.create("span", { attributes: { "aria-hidden": "true" } });
		const word = DOM.create("span");
		const reason = DOM.create("span", { className: "font-normal" });
		const pill = DOM.create(
			"button",
			{
				type: "button",
				attributes: { "aria-controls": list.id, "aria-describedby": list.id },
			},
			owner,
			mark,
			word,
			reason,
		);
		const wrapper = DOM.create("div", { className: "relative pointer-events-auto" }, pill, list);
		DOM.render(parent, column, wrapper);

		if (source.role === "publish") {
			owner.textContent = "Your tile health: ";
		} else if (source.role === "game") {
			owner.textContent = "MoQ Boy's tile health: ";
		} else {
			parent.run((effect) => {
				const name = effect.get(source.user.name) || fallbackName(this.broadcast.path);
				setText(owner, `${name}'s tile health: `);
			});
		}

		parent.run((effect) => {
			const current = effect.get(health);
			const { mark: symbol, word: verdict, pill: color } = GRADES[current.verdict];
			pill.className = `cursor-pointer font-bold outline-offset-2 focus-visible:outline-2 focus-visible:outline-white ${BOX} ${color}`;
			setText(mark, `${symbol} `);
			setText(word, verdict);
			const worst = cause(current);
			setText(reason, worst ? ` · ${worst.label} ${worst.value}` : "");

			// Rows are kept while they measure the same things, so reading one isn't interrupted by the next grade.
			const entries = evidence(current);
			while (list.children.length > entries.length) list.lastElementChild?.remove();
			for (const [index, entry] of entries.entries()) {
				let row = list.children[index];
				if (!row) {
					row = DOM.create("li", { className: "col-span-full grid grid-cols-subgrid" });
					for (const className of ["", "text-white/60", "", "text-right"])
						row.append(DOM.create("span", { className }));
					list.append(row);
				}
				const [verdict, subject, label, value] = Array.from(row.children) as HTMLElement[];
				const { mark, word, text } = GRADES[entry.verdict];
				verdict.className = text;
				setText(verdict, mark);
				verdict.role = "img";
				verdict.ariaLabel = word;
				setText(subject, entry.subject);
				setText(label, entry.label);
				setText(value, entry.value);
			}
			place();
		});

		const hovered = new Signal(false);
		const pressed = new Signal(false);
		// A tap also enters, but only its click should open the list, or the next tap couldn't close it.
		parent.event(wrapper, "pointerenter", (event) => {
			if (event.pointerType !== "touch") hovered.set(true);
		});
		parent.event(wrapper, "pointerleave", () => hovered.set(false));
		parent.event(pill, "click", () => pressed.update((prev) => !prev));
		parent.event(wrapper, "keydown", (event) => {
			if (event.key !== "Escape") return;
			hovered.set(false);
			pressed.set(false);
		});
		passDrags(parent, wrapper);
		// Taking focus from the game would stop it being played.
		if (source.role === "game") parent.event(pill, "mousedown", (event) => event.preventDefault());

		parent.run((effect) => {
			const open = effect.get(hovered) || effect.get(pressed);
			list.hidden = !open;
			pill.ariaExpanded = `${open}`;
			if (!open) return;
			// Over every other tile's overlay while it is read.
			DOM.setClass(effect, root, "z-[999]!");
			place();
		});

		// Below the pill and flush with its right edge, unless that would leave the window.
		function place() {
			if (list.hidden) return;
			const anchor = pill.getBoundingClientRect();
			const above = anchor.bottom + list.offsetHeight + INSET > window.innerHeight;
			list.style.top = above ? "" : "100%";
			list.style.bottom = above ? "100%" : "";
			const right = anchor.right - list.offsetWidth;
			const left = Math.max(INSET, Math.min(right, window.innerWidth - INSET - list.offsetWidth));
			list.style.transform = `translateX(${left - right}px)`;
		}
		return place;
	}

	// What a remote tile chose and received.
	#watched(effect: Effect, column: HTMLElement, source: WatchBroadcast | Game): HTMLElement {
		const switched = this.#switches(effect, source);

		const video = DOM.create("div", { className: "contents" });
		this.#renditions(effect, video, {
			catalog: source.video.catalog,
			active: source.video.active,
			error: source.video.error,
			switched,
			// Format: "avc1 1280x720 @ 2.5 Mbps"
			describe: (rendition) => {
				const size =
					rendition.codedWidth && rendition.codedHeight
						? `${rendition.codedWidth}x${rendition.codedHeight}`
						: "?x?";
				const bitrate = rendition.bitrate !== undefined ? ` @ ${formatBitrate(rendition.bitrate)}` : "";
				return `${rendition.codec.split(".").shift()} ${size}${bitrate}`;
			},
		});

		const audio = DOM.create("div", { className: "contents" });
		this.#renditions(effect, audio, {
			catalog: source.audio.catalog,
			active: source.audio.active,
			error: source.audio.error,
			minor: true,
			// Format: "opus 48kHz @ 64 kbps"
			describe: (rendition) => {
				const rate = rendition.sampleRate ? ` ${rendition.sampleRate / 1000}kHz` : "";
				const bitrate = rendition.bitrate !== undefined ? ` @ ${formatBitrate(rendition.bitrate)}` : "";
				return `${rendition.codec}${rate}${bitrate}`;
			},
		});

		const target = DOM.create("div", { className: "contents" });
		// The game always asks for its best, out of a connection of its own.
		if (source.role === "watch") this.#target(effect, target, source);
		this.#switch(effect, target, switched);
		column.append(video, target, audio);

		return this.#delivery(effect, source);
	}

	// What each of a local tile's renditions has sent, and the bitrate its encoder is asked for.
	#sent(parent: Effect, source: HangLocalSource): HTMLElement {
		const wide = "@max-xs:hidden";
		const columns: [string, string, (stats: ReturnType<typeof sent>[string]) => string][] = [
			["frames", wide, (stats) => (stats.frames ?? 0).toLocaleString()],
			["sent", "", (stats) => formatBytes(stats.bytes ?? 0)],
			// Audio has no keyframes and skips nothing.
			["keys", wide, (stats) => stats.keyframes?.toLocaleString() ?? "-"],
			["skipped", "", (stats) => stats.skipped?.toLocaleString() ?? "-"],
			["target", "", (stats) => (stats.bitrate == null ? "-" : formatBitrate(stats.bitrate))],
		];
		const cell = (tag: "th" | "td", className: string, text: string) =>
			DOM.create(tag, { className: `pl-2 text-right font-normal ${className}` }, text);

		const body = DOM.create("tbody");
		const heading = "text-white/60";
		const table = DOM.create(
			"table",
			{},
			DOM.create(
				"thead",
				{ className: heading },
				DOM.create(
					"tr",
					{},
					DOM.create("th", { className: "text-left font-normal" }, "publish"),
					...columns.map(([name, className]) => cell("th", className, name)),
				),
			),
			body,
		);

		const update = () => {
			body.replaceChildren(
				...Object.entries(sent(source.broadcast)).map(([id, stats]) =>
					DOM.create(
						"tr",
						{},
						DOM.create(
							"th",
							{ className: "text-left font-normal", scope: "row" },
							id.split("/").pop() ?? id,
						),
						...columns.map(([, className, read]) => cell("td", className, read(stats))),
					),
				),
			);
		};
		update();
		parent.interval(update, POLL);

		return DOM.create("div", { className: `absolute bottom-1 left-1 ${PANEL}` }, table);
	}

	// The latest simulcast switch while it is fresh, so the HUD can show the tile changing rendition.
	#switches(parent: Effect, source: WatchBroadcast | Game): Getter<Switch | undefined> {
		const latest = new Signal<Switch | undefined>(undefined);

		// The previous active rendition outlives each rerun, which is what makes the change visible.
		let previous: string | undefined;
		parent.run((effect) => {
			const active = effect.get(source.video.active);
			if (!active) return;
			if (previous && previous !== active) {
				const renditions = source.video.catalog.peek()?.renditions ?? {};
				const pixels = (name: string) => {
					const rendition = renditions[name];
					return (rendition?.codedWidth ?? 0) * (rendition?.codedHeight ?? 0);
				};
				latest.set({ from: previous, to: active, up: pixels(active) > pixels(previous) });
			}
			previous = active;
		});

		parent.run((effect) => {
			if (effect.get(latest)) effect.timer(() => latest.set(undefined), SWITCH);
		});

		return latest;
	}

	// One box per catalog rendition, the selected one ringed: amber just after selection moved to it,
	// red if it failed to decode, green otherwise.
	#renditions(
		parent: Effect,
		container: HTMLElement,
		props: {
			catalog: Getter<{ renditions: Record<string, Rendition> } | undefined>;
			active: Getter<string | undefined>;
			error: Getter<Error | undefined>;
			switched?: Getter<Switch | undefined>;
			/** Leave these off a small tile unless one failed, keeping its room for a graph. */
			minor?: boolean;
			describe: (rendition: Rendition) => string;
		},
	) {
		parent.run((effect) => {
			const catalog = effect.get(props.catalog);
			if (!catalog) return;

			const active = effect.get(props.active);
			const error = effect.get(props.error);
			const switched = props.switched ? effect.get(props.switched) : undefined;

			for (const [name, rendition] of Object.entries(catalog.renditions)) {
				// A small tile names only the selected rendition.
				const small = name === active && (!props.minor || error);
				let className = small ? PANEL : `${PANEL} @max-xs:hidden`;
				const details = DOM.create("span", { className: "@max-xs:hidden" }, ` ${props.describe(rendition)}`);
				let content = "";
				if (name === active) {
					// The source's selection: the decoder may still show the old rendition until this one arrives.
					content += " · selected";
					if (error) {
						className += " ring-2 ring-red-500";
						content += ` (${error.message})`;
					} else if (switched?.to === name) {
						className += " ring-2 ring-amber-400";
					} else {
						className += " ring-2 ring-green-500";
					}
				}
				DOM.render(
					effect,
					container,
					DOM.create("div", { className }, name.split("/").pop() ?? name, details, content),
				);
			}
		});
	}

	// What the tile asks of simulcast: the pixel budget its on-screen size and zoom set, and the share of the
	// downlink it was granted, so a downgrade reads as one or the other running out.
	#target(parent: Effect, container: HTMLElement, source: WatchBroadcast) {
		parent.run((effect) => {
			const pixels = effect.get(source.video.target)?.pixels;
			const grant = effect.get(source.grant);
			const parts = [];
			if (pixels !== undefined) parts.push(`target ${(pixels / 1_000_000).toFixed(2)} MP`);
			if (grant !== undefined) parts.push(`grant ${formatBitrate(grant)}`);
			if (!parts.length) return;
			DOM.render(effect, container, DOM.create("div", { className: PANEL }, parts.join(" · ")));
		});
	}

	// The latest simulcast switch, while it is fresh.
	#switch(parent: Effect, container: HTMLElement, switched: Getter<Switch | undefined>) {
		parent.run((effect) => {
			const change = effect.get(switched);
			if (!change) return;
			const label = (name: string) => name.split("/").pop();
			const content = `${change.up ? "▲" : "▼"} selected ${label(change.from)} → ${label(change.to)}`;
			const className = `${BOX} bg-amber-400 text-black font-bold`;
			DOM.render(effect, container, DOM.create("div", { className }, content));
		});
	}

	// How far the tile trails its publisher and sparklines of what its decoders received, plus the counters that
	// explain a bad one.
	#delivery(parent: Effect, source: WatchBroadcast | Game): HTMLElement {
		const panel = DOM.create("div", { className: `absolute bottom-1 left-1 ${PANEL} ${GRAPHS}` });

		const bitrate = graph(parent, "Video", { color: "#a855f7", format: formatBitrate });
		const fps = graph(parent, "Frame rate", { color: "#facc15", format: formatFps });
		const jitter = graph(parent, "Audio jitter", { color: "#fb7185", format: formatMillis });
		const videoCounters = DOM.create("div");
		const audioCounters = DOM.create("div");
		const live = DOM.create("div");
		// Apart from the line above, since it trusts two clocks to agree.
		const estimate = DOM.create("div", { className: "text-white/60 empty:hidden" });
		const measure = () => {
			const { playoutDelayMs, liveMs, estimatedWallDeltaMs } = this.#latency(source);
			const buffer = `buf ${formatMillis(playoutDelayMs)}`;
			setText(live, liveMs === undefined ? buffer : `${buffer} · ~${formatMillis(liveMs)} live`);
			setText(
				estimate,
				estimatedWallDeltaMs === undefined ? "" : `est. ~${formatMillis(estimatedWallDeltaMs)} (wall clock)`,
			);
		};
		measure();
		// Most telling first, since a small tile keeps only the rows that fit.
		panel.append(live, estimate);
		// The game starts muted.
		if (source.role === "game") panel.append(bitrate.el, fps.el, jitter.el);
		else panel.append(jitter.el, bitrate.el, fps.el);
		panel.append(videoCounters, audioCounters);

		// Start from the counters as they stand, so turning Inspect MoQ on mid-call draws no spike.
		const received = () => {
			const video = source.video.stats.peek();
			return { when: at(), frames: video?.frames ?? 0, bytes: video?.bytes ?? 0, video };
		};
		let previous = received();
		parent.interval(() => {
			measure();
			const current = received();
			const elapsed = (current.when - previous.when) / 1000;

			// A decoder that restarted counts from zero, which reads as no rate rather than a negative one.
			const rate = (count: number, before: number) =>
				elapsed > 0 && count > before ? (count - before) / elapsed : undefined;
			const bytes = rate(current.bytes, previous.bytes);
			bitrate.push(bytes !== undefined ? bytes * 8 : undefined);
			fps.push(rate(current.frames, previous.frames));
			previous = current;
			jitter.push(source.audio.jitter?.peek()?.asMillis());

			const video = current.video;
			videoCounters.textContent = video
				? `late ${video.late} · stalls ${video.stalls} (${formatMillis(video.stalled.asMillis())})`
				: "no video";

			const audio = source.audio.stats.peek();
			audioCounters.textContent = audio
				? `late ${audio.late} · underruns ${audio.underruns} · skips ${audio.skips}`
				: "no audio";
		}, POLL);

		return panel;
	}

	#latency(source: WatchBroadcast | Game) {
		return latency(source.delay.peek(), source.connection.probe.peek()?.rtt, this.broadcast.video.wallDeltaMs);
	}

	/** What the shared diagnostics say of this tile, or undefined while Inspect MoQ is off. */
	tile(): Tile | undefined {
		const health = this.#grade?.peek();
		if (!health) return undefined;
		const source = this.broadcast.source;
		if (source.role === "publish") return { role: source.role, health };
		return {
			role: source.role,
			health,
			playback: { latency: this.#latency(source), video: source.video, audio: source.audio },
			connection: source.role === "game" ? source.connection : undefined,
		};
	}

	close() {
		this.signals.close();
	}
}

// The transport's counters worth a line each, leaving out what it doesn't count.
function summarize(stats: Moq.Connection.Stats | undefined): string {
	const { estimatedSendRate, packetsLost, bytesLost, creditStalls, creditStalled } = stats ?? {};
	const lines = [];
	if (estimatedSendRate !== undefined) lines.push(`uplink ${formatBitrate(estimatedSendRate)}`);
	const lost = [];
	if (packetsLost !== undefined) lost.push(`${packetsLost.toLocaleString()} packets`);
	if (bytesLost !== undefined) lost.push(formatBytes(bytesLost));
	if (lost.length) lines.push(`lost ${lost.join(" · ")}`);
	if (creditStalls !== undefined) {
		lines.push(`credit stalls ${creditStalls} (${formatMillis(creditStalled?.asMillis() ?? 0)})`);
	}
	return lines.join("\n");
}

const TRANSPORTS: Record<Moq.Connection.Transport, string> = {
	webtransport: "WebTransport / QUIC",
	websocket: "WebSocket / QMux",
};

/** What the room-wide panel reads of the connection. */
type Network = Link & Pick<Moq.Connection, "probe" | "sample" | "viewers">;

/**
 * The room-wide half of the Inspect MoQ HUD: the connection's transport and what it counts, its PROBE round trip
 * and receive estimate, the PROBE target every watched tile's ceiling adds up to, and a button that copies all of
 * it with every tile's measurements. Observing PROBE asks the relay for updates and observing the transport samples
 * it, so both are only observed while Inspect MoQ is on.
 */
export class NetworkDebug {
	#connection: Network;
	#tiles: Iterable<Debug>;
	#signals = new Effect();

	constructor(connection: Network, tiles: Iterable<Debug>, parent: HTMLElement) {
		this.#connection = connection;
		this.#tiles = tiles;
		this.#signals.run(this.#render.bind(this, parent));
	}

	#render(parent: HTMLElement, effect: Effect) {
		if (!effect.get(Settings.debug.tracks)) return;

		const panel = DOM.create("div", {
			className: `absolute top-2 -left-2 z-[1000] pointer-events-none select-none ${PANEL} ${GRAPHS}`,
			attributes: { role: "region", "aria-label": "Network diagnostics" },
		});
		const transport = DOM.create("div");
		const rtt = graph(effect, "PROBE round trip", { color: "#00dfff", format: formatMillis });
		const estimate = DOM.create("div");
		const target = DOM.create("div");
		const transportCounters = DOM.create("div", { className: "empty:hidden whitespace-pre" });
		panel.append(transport, rtt.el, estimate, target, transportCounters, this.#share(effect));

		effect.run((effect) => {
			const current = effect.get(this.#connection.transport);
			const liveness = effect.get(this.#connection.liveness);
			const parts = current
				? [TRANSPORTS[current], liveness, datagrams(current, liveness) ? "datagram-capable" : "no datagrams"]
				: [effect.get(this.#connection.status)];
			transport.textContent = parts.filter(Boolean).join(" · ");
		});

		effect.cleanup(this.#connection.probe.subscribe(() => {}));
		effect.cleanup(this.#connection.sample.subscribe(() => {}));

		// A reading can outlast the poll, and a late one must not replace a newer.
		let reading = false;
		const count = async () => {
			if (reading) return;
			reading = true;
			try {
				transportCounters.textContent = summarize(await counters(this.#connection));
			} finally {
				reading = false;
			}
		};

		effect.interval(() => {
			const probe = this.#connection.probe.peek();
			const roundTrip = probe?.rtt;
			rtt.push(roundTrip && !roundTrip.isZero() ? roundTrip.asMillis() : undefined);

			const recv = probe?.estimatedRecvRate;
			estimate.textContent = `downlink ${recv ? formatBitrate(recv) : "-"}`;
			const wanted = this.#connection.viewers.peek()?.target.peek();
			target.textContent = `PROBE target ${wanted ? formatBitrate(wanted) : "-"}`;
			effect.spawn(count);
		}, POLL);

		DOM.render(effect, parent, panel);
	}

	// Copies the diagnostics, then says for a moment whether it could.
	#share(parent: Effect): HTMLElement {
		const button = DOM.create("button", {
			type: "button",
			className:
				"pointer-events-auto cursor-pointer rounded border border-white/30 px-2 py-0.5 hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white",
			attributes: { "aria-live": "polite" },
		});
		passDrags(parent, button);
		// Taking focus from the game would stop it being played, and so change what is measured.
		parent.event(button, "mousedown", (event) => event.preventDefault());

		const result = new Signal<"Copied" | "Couldn't copy" | undefined>(undefined);
		parent.run((effect) => {
			const shown = effect.get(result);
			button.textContent = shown ?? "Copy diagnostics";
			if (shown) effect.timer(() => result.set(undefined), COPIED);
		});
		parent.event(button, "click", () => {
			const tiles = Array.from(this.#tiles).flatMap((debug) => debug.tile() ?? []);
			copy(diagnostics(this.#connection, tiles)).then(
				() => result.set("Copied"),
				(err) => {
					// Denied permission or an insecure context; say so instead of claiming success.
					console.error("Failed to copy diagnostics", err);
					result.set("Couldn't copy");
				},
			);
		});
		return button;
	}

	close() {
		this.#signals.close();
	}
}

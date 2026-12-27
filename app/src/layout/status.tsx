import type * as Moq from "@moq/net";
import type { JSX } from "@solidjs/web";
import { type Accessor, createMemo, Show } from "solid-js";
import Settings from "../settings";
import { solid } from "../util/solid";
import { Banner } from "./banner";

/** What the header reads from the room's connection. */
export type Connection = Pick<
	Moq.Connection,
	"status" | "transport" | "liveness" | "failure" | "error" | "probe" | "retry"
>;

/** Where the room's connection stands, as a visitor sees it. */
type Status =
	/** Dialing for the first time, or waiting for a relay to dial. */
	| { kind: "connecting" }
	| { kind: "connected"; transport: Moq.Connection.Transport | undefined }
	/** Still up, but not heard from lately. */
	| { kind: "stalled" }
	/** Dialing again after `failure`, or `waiting` to. */
	| { kind: "reconnecting"; failure: Error; waiting: boolean }
	/** Given up until someone retries. */
	| { kind: "offline"; error: Error };

/** Track where `connection` stands until the current owner is disposed. */
export function trackStatus(connection: Connection): Accessor<Status> {
	const status = solid(connection.status);
	const transport = solid(connection.transport);
	const liveness = solid(connection.liveness);
	const failure = solid(connection.failure);
	const error = solid(connection.error);

	return createMemo((): Status => {
		if (status() === "connected") {
			return liveness() === "stale" ? { kind: "stalled" } : { kind: "connected", transport: transport() };
		}
		const stopped = error();
		if (stopped) return { kind: "offline", error: stopped };
		const failed = failure();
		if (failed) return { kind: "reconnecting", failure: failed, waiting: status() === "disconnected" };
		return { kind: "connecting" };
	});
}

/** Why a connection failed. A WebTransport session dropped during setup may give no message. */
function reason(error: Error): string {
	return error.message || "the connection failed";
}

// The pill's text, its color, and what its tooltip adds.
function describe(status: Status): { label: string; dot: string; detail: string } {
	switch (status.kind) {
		case "connecting":
			return { label: "Connecting…", dot: "bg-amber-400 animate-pulse", detail: "Reaching the relay" };
		case "stalled":
			return {
				label: "Connection stalled…",
				dot: "bg-amber-400 animate-pulse",
				detail: "The relay stopped answering",
			};
		case "reconnecting":
			return { label: "Reconnecting…", dot: "bg-amber-400 animate-pulse", detail: reason(status.failure) };
		case "offline":
			return { label: "Offline", dot: "bg-red-500", detail: reason(status.error) };
		case "connected":
			switch (status.transport) {
				case "webtransport":
					return { label: "QUIC", dot: "bg-green-500", detail: "Connected over QUIC" };
				case "websocket":
					return {
						label: "WS",
						dot: "bg-green-500",
						detail: "Connected over WebSocket, the fallback for QUIC",
					};
				case undefined:
					return { label: "Connected", dot: "bg-green-500", detail: "Connected" };
			}
	}
}

// Reading the probe asks the relay to keep measuring it. Mount only while Inspect MoQ is on.
function RoundTrip(props: { connection: Connection; connected: boolean }): JSX.Element {
	const probe = solid(props.connection.probe);
	const rtt = () => {
		const rtt = props.connected ? probe()?.rtt : undefined;
		return rtt && !rtt.isZero() ? `${Math.max(1, Math.round(rtt.asMillis()))} ms` : undefined;
	};
	return <Show when={rtt()}>{(rtt) => <span class="font-normal tabular-nums text-white/70">{rtt()}</span>}</Show>;
}

/** The connection's state and transport beside the logo, which toggles Inspect MoQ when pressed. */
export function StatusPill(props: { connection: Connection }): JSX.Element {
	const status = trackStatus(props.connection);
	const view = createMemo(() => describe(status()));
	const inspecting = solid(Settings.debug.tracks);
	const waiting = () => {
		const current = status();
		return current.kind === "reconnecting" && current.waiting;
	};

	return (
		// Its own row on mobile, where it doesn't fit beside the logo and navigation.
		<div class="flex items-center gap-2 text-sm max-md:order-last max-md:mt-2 max-md:basis-full md:ml-3 md:mr-auto">
			<button
				type="button"
				aria-pressed={inspecting() ? "true" : "false"}
				title={view().detail}
				onClick={() => Settings.debug.tracks.update((prev) => !prev)}
				class="flex items-center gap-2 whitespace-nowrap rounded-full bg-black/80 px-3 py-2 font-semibold text-white backdrop-blur-sm transition-all cursor-pointer hover:bg-gray-700"
			>
				<span class={`size-2 shrink-0 rounded-full ${view().dot}`} />
				{view().label}
				<Show when={inspecting()}>
					<RoundTrip connection={props.connection} connected={status().kind === "connected"} />
				</Show>
				<span class="sr-only">, Inspect MoQ</span>
			</button>
			{/* Announced apart from the button, whose round trip changes all the time. */}
			<span role="status" class="sr-only">
				{status().kind === "connected" ? view().detail : view().label}
			</span>
			<Show when={waiting()}>
				<button
					type="button"
					class="relative whitespace-nowrap rounded-full bg-amber-400 px-3 py-2 font-semibold text-black transition-all cursor-pointer hover:bg-amber-300"
					onClick={() => props.connection.retry()}
				>
					Retry now
				</button>
			</Show>
		</div>
	);
}

/** Says why the connection gave up, and calls `retry` on request. */
export function StatusBanner(props: { connection: Connection; retry: () => void }): JSX.Element {
	const error = solid(props.connection.error);
	return (
		<Show when={error()}>
			{(error) => (
				<Banner action="Retry" onAction={() => props.retry()}>
					Couldn't connect to this hang: {reason(error())}
				</Banner>
			)}
		</Show>
	);
}

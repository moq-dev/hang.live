import { Route, Router, type RouteSectionProps, useCurrentMatches, useLocation } from "@solidjs/router";
import { createMemo, onCleanup, Show } from "solid-js";
import type { JSX } from "solid-js/jsx-runtime";
import { render } from "solid-js/web";
import { About } from "./about";
import { NotFound } from "./not-found";
import Privacy from "./privacy";
import * as Protocol from "./protocol";
import { Canvas } from "./room/canvas";
import { Sup } from "./sup";

function Hang(): JSX.Element {
	return (
		<Router root={Root}>
			<Route path="/" component={() => <About />} />
			<Route path="/about" component={() => <About />} />
			<Route path="/privacy" component={() => <Privacy />} />
			<Route path="*" component={() => <Fallback />} />
		</Router>
	);
}

// The router matches no route at all, not even `*`, when the path has an empty segment like `/a//b`.
function Root(props: RouteSectionProps): JSX.Element {
	const matches = useCurrentMatches();
	return (
		<Show when={matches().length > 0} fallback={<NotFound />}>
			{props.children}
		</Show>
	);
}

function Fallback() {
	const path = useLocation();
	const room = createMemo(() => roomName(path.pathname));
	return (
		<Show when={room() !== undefined} fallback={<NotFound />}>
			<RoomCanvas>
				{(canvas) => (
					// Keyed, so nothing said, shared, or switched on in one room carries into the next.
					<Show when={room()} keyed>
						{(name) => <Sup canvas={canvas} room={name} />}
					</Show>
				)}
			</RoomCanvas>
		</Show>
	);
}

// The room a `/@name` path opens, unless its name is one the Worker would refuse.
function roomName(pathname: string): string | undefined {
	if (!pathname.startsWith("/@")) return undefined;
	try {
		const name = decodeURIComponent(pathname.slice(2));
		return Protocol.isValidRoom(name) ? name : undefined;
	} catch {
		// Malformed escapes, like `/@%zz`.
		return undefined;
	}
}

// The room's full-page WebGL canvas, created only once a room opens so other pages hold no GPU context.
// It outlives a switch between rooms, since the `*` route stays mounted.
function RoomCanvas(props: { children: (canvas: Canvas) => JSX.Element }): JSX.Element {
	const background = (<canvas class="fixed inset-0 w-full h-full bg-black" />) as HTMLCanvasElement;
	const canvas = new Canvas(background);
	onCleanup(() => canvas.close());

	return (
		<>
			{background}
			{props.children(canvas)}
		</>
	);
}

const hang = document.getElementById("hang");
if (!hang) {
	throw new Error("No hang element found");
}

render(() => <Hang />, hang);

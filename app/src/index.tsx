import { Route, Router, type RouteSectionProps, useCurrentMatches, useLocation } from "@solidjs/router";
import { onCleanup, Show } from "solid-js";
import type { JSX } from "solid-js/jsx-runtime";
import { render } from "solid-js/web";
import { About } from "./about";
import { NotFound } from "./not-found";
import Privacy from "./privacy";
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
	return (
		<Show when={path.pathname.startsWith("/@")} fallback={<NotFound />}>
			<RoomCanvas>{(canvas) => <Sup canvas={canvas} room={path.pathname.slice(2)} />}</RoomCanvas>
		</Show>
	);
}

// The room's full-page WebGL canvas, created only once a room opens so other pages hold no GPU context.
// It outlives a switch between rooms, since the `*` route stays mounted. `touch-none` keeps a swipe or pinch on the
// background from reaching the browser, where pull-to-refresh or page zoom would drop or disrupt a call.
function RoomCanvas(props: { children: (canvas: Canvas) => JSX.Element }): JSX.Element {
	const background = (<canvas class="fixed inset-0 w-full h-full bg-black touch-none" />) as HTMLCanvasElement;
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

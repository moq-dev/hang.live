import { createRouter, type RouteSectionProps, useLocation, useRouteMatches } from "@solidjs/router";
import { type JSX, render } from "@solidjs/web";
import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { About } from "./about";
import { NotFound } from "./not-found";
import Privacy from "./privacy";
import * as Protocol from "./protocol";
import { Canvas } from "./room/canvas";
import { Sup } from "./sup";

const Router = createRouter({
	routes: [
		{ path: "/", component: About },
		{ path: "/about", component: About },
		{ path: "/privacy", component: Privacy },
		{ path: "*", component: Fallback },
	],
});

// The router matches no route at all, not even `*`, when the path has an empty segment like `/a//b`.
function Root(props: RouteSectionProps): JSX.Element {
	const matches = useRouteMatches();
	return (
		<Show when={matches().length > 0} fallback={<NotFound />}>
			{props.children}
		</Show>
	);
}

function Fallback() {
	const path = useLocation();
	const room = createMemo(() => roomName(path.pathname));
	// Solid mounts a replacement before cleaning up what it replaces, so a switch shows no room in between. The next
	// room then never shares the canvas, camera, or microphone with the one being left.
	const [entered, setEntered] = createSignal<string | undefined>(undefined);
	createEffect(room, (name) => {
		setEntered(name);
	});
	return (
		<Show when={room() !== undefined} fallback={<NotFound />}>
			<RoomCanvas>
				{(canvas) => (
					// Keyed, so nothing said, shared, or switched on in one room carries into the next.
					<Show when={entered() === room() && room()} keyed>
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

render(() => <Router>{(props) => <Root {...props} />}</Router>, hang);

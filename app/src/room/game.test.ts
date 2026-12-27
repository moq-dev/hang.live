import { afterEach, expect, test } from "bun:test";
import { Signal } from "@moq/signals";
import { Game } from "./game";

let relay: ReturnType<typeof Bun.serve> | undefined;
let game: Game | undefined;
afterEach(async () => {
	game?.close();
	game = undefined;
	await relay?.stop(true);
	relay = undefined;
});

test("a refused demo relay reports an error, and a retry clears it and dials again", async () => {
	let dials = 0;
	relay = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch() {
			dials++;
			return new Response("refused", { status: 403 });
		},
	});
	game = new Game({ relay: relay.url.href, video: new Signal(true), audio: new Signal(false) });
	expect(game.error.peek()).toBeUndefined();
	expect(await game.error.changed()).toBeInstanceOf(Error);
	const first = dials;
	expect(first).toBeGreaterThan(0);

	const cleared = game.error.changed();
	game.retry();
	expect(await cleared).toBeUndefined();
	expect(await game.error.changed()).toBeInstanceOf(Error);
	expect(dials).toBeGreaterThan(first);
	expect(game.live.peek()).toBe(false);
});

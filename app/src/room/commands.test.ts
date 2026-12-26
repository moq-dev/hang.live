import { expect, mock, spyOn, test } from "bun:test";
import { Manual } from "@moq/clock/test";
import * as Json from "@moq/json";
import * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import { Game } from "./game";

test("the game delivers every press and release across snapshot rollovers in one millisecond", async () => {
	const clock = new Manual().install();
	// Give the game a local connection so we can read its command track like the emulator.
	const origin = new Moq.Origin.Producer();
	const routes = origin.announced(Moq.Path.from("viewer/boy"));
	mock.module("@moq/net", () => ({
		...Moq,
		Connection: class {
			origin = new Signal(origin);
			status = new Signal("connected");
			close() {
				origin.close();
			}
		},
	}));
	// atOrAfter logs each adjustment on the stopped clock.
	const debug = spyOn(console, "debug").mockImplementation(() => {});
	const game = new Game({ relay: "https://game.test", video: new Signal(false), audio: new Signal(false) });
	try {
		game.input.set("keys");
		const route = await routes.next();
		if (route?.kind !== "present") throw new Error("missing command broadcast");
		const request = origin.request(route.prefix);
		const broadcast = await request.broadcast();
		const commands = new Json.Snapshot.Consumer({ track: broadcast.track("command") });
		try {
			expect((await commands.next())?.value).toEqual({ type: "buttons", buttons: [] });
			// @moq/json starts a new snapshot after 256 deltas.
			for (let tap = 0; tap < 130; tap++) {
				game.press("a");
				expect((await commands.next())?.value).toEqual({ type: "buttons", buttons: ["a"] });
				game.release("a");
				expect((await commands.next())?.value).toEqual({ type: "buttons", buttons: [] });
			}
		} finally {
			commands.close();
			request.close();
		}
	} finally {
		routes.close();
		game.close();
		debug.mockRestore();
		clock.close();
	}
});

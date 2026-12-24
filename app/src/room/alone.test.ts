import { afterEach, beforeEach, expect, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import * as Moq from "@moq/net";
import { Effect, Signal } from "@moq/signals";
import { whileAlone } from "./alone";

const NOBODY: ReadonlyMap<Moq.Path.Valid, string> = new Map();
const SOMEONE: ReadonlyMap<Moq.Path.Valid, string> = new Map([[Moq.Path.from("them"), "Them"]]);

let clock: Manual;
let installed: Clock.Installed;
let room: Moq.Origin.Producer;
let origin: Signal<Moq.Origin.Reader | undefined>;
let names: Signal<ReadonlyMap<Moq.Path.Valid, string>>;
let effect: Effect;
// Every start and stop so far.
let log: string[];

beforeEach(() => {
	clock = new Manual();
	installed = clock.install();
	room = new Moq.Origin.Producer();
	origin = new Signal<Moq.Origin.Reader | undefined>(undefined);
	names = new Signal(NOBODY);
	effect = new Effect();
	log = [];
	whileAlone(effect, { origin, names }, (effect) => {
		log.push("start");
		effect.cleanup(() => log.push("stop"));
	});
});
afterEach(() => {
	effect.close();
	room.close();
	installed.close();
});

const wait = (seconds: number) => clock.advance(Clock.Duration.secs(seconds));

test("an empty room starts once, at once, but only when its list is complete", async () => {
	await wait(10);
	expect(log).toEqual([]);

	origin.set(room.consume());
	await wait(0);
	expect(log).toEqual(["start"]);
	await wait(10);
	expect(log).toEqual(["start"]);

	names.set(SOMEONE);
	await wait(0);
	expect(log).toEqual(["start", "stop"]);
});

test("the first time everyone leaves, they get a moment to reconnect", async () => {
	names.set(SOMEONE);
	origin.set(room.consume());
	await wait(10);
	names.set(NOBODY);
	await wait(2.9);
	names.set(SOMEONE);
	await wait(10);
	expect(log).toEqual([]);

	names.set(NOBODY);
	await wait(2.9);
	expect(log).toEqual([]);
	await wait(0.2);
	expect(log).toEqual(["start"]);
});

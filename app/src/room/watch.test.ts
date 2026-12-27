import { afterAll, expect, mock, test } from "bun:test";
import * as Moq from "@moq/net";
import { Signal } from "@moq/signals";
import * as Watch from "@moq/watch";

// Every player a broadcast opens, whose inputs decide what is downloaded.
const players: Watch.Player[] = [];
const Player = Watch.Player;
mock.module("@moq/watch", () => ({
	...Watch,
	Player: class extends Player {
		constructor(props: Watch.PlayerProps) {
			super(props);
			players.push(this);
		}
	},
}));
const { WatchBroadcast } = await import("./watch");
afterAll(() => mock.restore());

// Signals settle on microtasks, all of which run before the next task.
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test("muting a peer stops its audio alone, and the room's mute still silences everyone", async () => {
	const origin = new Moq.Origin.Producer();
	const connection = {
		origin: new Signal(origin.consume()),
		transport: new Signal(undefined),
		viewers: undefined,
	} as unknown as Moq.Connection;
	const audio = new Signal(true);
	const watch = (name: string, muted?: Signal<boolean>) =>
		new WatchBroadcast({ connection, name: Moq.Path.from(name), audio, video: new Signal(false), muted });

	// Muted before it ever connected, as one that rejoins is.
	const remembered = new Signal(true);
	const broadcasts = [watch("alice/camera", remembered), watch("bob/camera")];
	const downloading = async () => {
		await settle();
		return players.map((player) => player.emitter.out.enabled.peek());
	};
	try {
		expect(await downloading()).toEqual([false, true]);

		remembered.set(false);
		expect(await downloading()).toEqual([true, true]);

		broadcasts[1].muted.set(true);
		expect(await downloading()).toEqual([true, false]);

		audio.set(false);
		expect(await downloading()).toEqual([false, false]);
		broadcasts[1].muted.set(false);
		expect(await downloading()).toEqual([false, false]);

		audio.set(true);
		expect(await downloading()).toEqual([true, true]);
	} finally {
		for (const broadcast of broadcasts) broadcast.close();
		origin.close();
	}
});

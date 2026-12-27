import { expect, test } from "bun:test";
import * as Moq from "@moq/net";
import { Member } from "@moq/room";
import { Signal } from "@moq/signals";
import Settings from "../settings";
import { WatchBroadcast } from "./watch";

// Signals settle on microtasks, all of which run before the next task.
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test("each member's player combines room and peer controls without affecting other members", async () => {
	const connection = new Moq.Connection();
	const { enabled, volume } = Settings.audio;
	const initial = { enabled: enabled.peek(), volume: volume.peek() };
	const watch = (path: string, muted: boolean) =>
		new WatchBroadcast({
			member: new Member({ kind: "camera", path: Moq.Path.from(path) }),
			connection,
			visible: new Signal(false),
			muted: new Signal(muted),
			volume: new Signal(1),
		});
	const alice = watch("alice/camera", true);
	const bob = watch("bob/camera", false);
	const levels = async () => {
		await settle();
		return [alice, bob].map(({ member }) => {
			const { emitter } = member.player;
			return emitter.out.enabled.peek() ? emitter.in.volume.peek() : 0;
		});
	};
	try {
		enabled.set(true);
		volume.set(2);
		expect(await levels()).toEqual([0, 2]);
		alice.volume.set(0.75);
		alice.muted.set(false);
		expect(await levels()).toEqual([1.5, 2]);
		bob.muted.set(true);
		expect(await levels()).toEqual([1.5, 0]);
		enabled.set(false);
		expect(await levels()).toEqual([0, 0]);
		bob.muted.set(false);
		volume.set(0.5);
		expect(await levels()).toEqual([0, 0]);
		enabled.set(true);
		expect(await levels()).toEqual([0.375, 0.5]);
	} finally {
		for (const watch of [alice, bob]) {
			watch.close();
			watch.member.close();
		}
		connection.close();
		enabled.set(initial.enabled);
		volume.set(initial.volume);
	}
});

import { expect, spyOn, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import * as Json from "@moq/json";
import * as Net from "@moq/net";
import { Chat } from "@moq/room";
import { Effect, Signal } from "@moq/signals";
import { chatFields, consumeExtras, type ExtendedCatalog, locationFields, serveExtras } from "./metadata";

async function flush() {
	for (let i = 0; i < 30; i++) await Promise.resolve();
}

test("location edits keep an existing subscription alive", async () => {
	const net = new Net.Broadcast.Producer();
	const catalog = new Signal<ExtendedCatalog>({});
	const location = locationFields();
	const effect = new Effect();
	try {
		serveExtras(
			{ out: { active: new Signal<Net.Broadcast.Producer | undefined>(net) }, catalog },
			location,
			chatFields(),
			effect,
		);
		await flush();
		const broadcast = net.consume();
		const consumer = new Json.Snapshot.Consumer<{ window: { position?: { x: number } } }>({
			track: broadcast.track("hang/location.json"),
		});
		await consumer.next();
		location.window.position.set({ x: 1 });
		await flush();
		expect((await consumer.next())?.value.window.position).toEqual({ x: 1 });
		consumer.close();
		broadcast.close();
	} finally {
		effect.close();
		net.close();
	}
});

test("a watched window stays locked until its location arrives", () => {
	const extras = consumeExtras({
		out: {
			catalog: new Signal<ExtendedCatalog>({}),
			active: new Signal<Net.Broadcast.Consumer | undefined>(undefined),
		},
	});
	try {
		expect(extras.location.window.handle.peek()).toBeUndefined();
	} finally {
		extras.close();
	}
});

test("a window peers may not move hides its handle and echoes from them", async () => {
	const net = new Net.Broadcast.Producer();
	const catalog = new Signal<ExtendedCatalog>({});
	const local = locationFields();
	local.window.handle.set("h1");
	const effect = new Effect();
	serveExtras(
		{ out: { active: new Signal<Net.Broadcast.Producer | undefined>(net) }, catalog },
		local,
		chatFields(),
		effect,
	);
	const extras = consumeExtras({
		out: { catalog, active: new Signal<Net.Broadcast.Consumer | undefined>(net.consume()) },
	});
	try {
		local.peers.positions.set({ peer: { x: 0.5, id: "m1" } });
		await flush();
		expect(extras.location.window.handle.peek()).toBe(local.window.handle.peek());
		// An empty list still tells peers to wait for the echo.
		expect(extras.location.window.applied.peek()).toEqual([]);
		expect(extras.location.peers.positions.peek()).toEqual({ peer: { x: 0.5, id: "m1" } });

		local.window.movable.set(false);
		await flush();
		expect(extras.location.window.handle.peek()).toBeUndefined();
		expect(extras.location.window.applied.peek()).toBeUndefined();
		// Asking others to move doesn't depend on it.
		expect(extras.location.peers.positions.peek()).toEqual({ peer: { x: 0.5, id: "m1" } });
	} finally {
		extras.close();
		effect.close();
		net.close();
	}
});

test("removed chat catalog entries clear stale typing", async () => {
	const net = new Net.Broadcast.Producer();
	const catalog = new Signal<ExtendedCatalog | undefined>({ hang: { chat: { track: "hang/chat.json" } } });
	const active = new Signal<Net.Broadcast.Consumer | undefined>(net.consume());
	const track = net.createTrack("hang/chat.json", { timescale: Net.Time.Timescale.MILLI });
	if (!track) throw new Error("hang/chat.json already exists");
	const publisher = new Json.Snapshot.Producer({ track });
	publisher.update({ typing: true }, Net.Time.Timestamp.now());
	const extras = consumeExtras({ out: { catalog, active } });
	try {
		await flush();
		expect(extras.chat.typing.active.peek()).toBe(true);
		catalog.set({});
		await flush();
		expect(extras.chat.typing.active.peek()).toBeUndefined();
	} finally {
		extras.close();
		publisher.finish();
		net.close();
	}
});

test("windowed chat delivers a repeated message twice", async () => {
	const net = new Net.Broadcast.Producer();
	const catalog = new Signal<ExtendedCatalog>({});
	const local = chatFields();
	const effect = new Effect();
	serveExtras(
		{ out: { active: new Signal<Net.Broadcast.Producer | undefined>(net) }, catalog },
		locationFields(),
		local,
		effect,
	);
	const extras = consumeExtras({
		out: { catalog, active: new Signal<Net.Broadcast.Consumer | undefined>(net.consume()) },
	});
	const seen: (string | undefined)[] = [];
	const dispose = extras.chat.message.latest.subscribe((value) => seen.push(value));
	try {
		await flush();
		local.message.latest.set("lol", true);
		await flush();
		local.message.latest.set("lol", true);
		await flush();
		expect(seen.filter((value) => value === "lol")).toHaveLength(2);
		expect(extras.chat.message.latest.peek()).toBe("lol");

		// An unrelated catalog edit, such as a camera toggle, must not reopen the window and replay it.
		catalog.update((prev) => ({ ...prev, version: (prev.version ?? 0) + 1 }));
		await flush();
		expect(seen.filter((value) => value === "lol")).toHaveLength(2);
	} finally {
		dispose();
		extras.close();
		effect.close();
		net.close();
	}
});

test("a malformed location never reaches the UI", async () => {
	const net = new Net.Broadcast.Producer();
	const catalog = new Signal<ExtendedCatalog | undefined>({ hang: { location: { track: "hang/location.json" } } });
	const track = net.createTrack("hang/location.json", { timescale: Net.Time.Timescale.MILLI });
	if (!track) throw new Error("hang/location.json already exists");
	const publisher = new Json.Snapshot.Producer({ track });
	publisher.update({ window: { position: { x: "left" } } }, Net.Time.Timestamp.now());
	const extras = consumeExtras({
		out: { catalog, active: new Signal<Net.Broadcast.Consumer | undefined>(net.consume()) },
	});
	try {
		await flush();
		expect(extras.location.window.position.peek()).toBeUndefined();
	} finally {
		extras.close();
		publisher.finish();
		net.close();
	}
});

test("a peer's stacking order and out-of-range scale never reach the UI", async () => {
	const net = new Net.Broadcast.Producer();
	const catalog = new Signal<ExtendedCatalog>({
		hang: { location: { track: "hang/location.json" }, live: { track: "hang/live.json" } },
	});
	const snapshot = net.createTrack("hang/location.json", { timescale: Net.Time.Timescale.MILLI });
	const datagrams = net.createDatagrams("hang/live.json", { timescale: Net.Time.Timescale.MILLI });
	if (!snapshot || !datagrams) throw new Error("track already exists");
	const publisher = new Json.Snapshot.Producer({ track: snapshot });
	publisher.update(
		{
			window: { position: { x: 0.1, y: 0.2, z: 1e9, s: 1e9 } },
			peers: { positions: { a: { x: 0, y: 0, z: 1e9, s: 0, id: "m1" } } },
		},
		Net.Time.Timestamp.now(),
	);
	const extras = consumeExtras({
		out: { catalog, active: new Signal<Net.Broadcast.Consumer | undefined>(net.consume()) },
	});
	try {
		await flush();
		expect(extras.location.window.position.peek()).toEqual({ x: 0.1, y: 0.2, s: 4 });
		expect(extras.location.peers.positions.peek()).toEqual({ a: { x: 0, y: 0, s: 0.25, id: "m1" } });

		const live = { window: { x: 0, y: 0, z: 1e9, s: -3 }, peer: { handle: "a", position: { z: 1e9, s: 2 } } };
		datagrams.write({
			timestamp: Net.Time.Timestamp.now(),
			payload: new TextEncoder().encode(JSON.stringify(live)),
		});
		await flush();
		expect(extras.location.live.window.peek()).toEqual({ x: 0, y: 0, s: 0.25 });
		expect(extras.location.live.peer.peek()).toEqual({ handle: "a", position: { s: 2 } });
	} finally {
		extras.close();
		publisher.finish();
		datagrams.finish();
		net.close();
	}
});

test("a late joiner applies only the newest retained chat message", async () => {
	const net = new Net.Broadcast.Producer();
	const catalog = new Signal<ExtendedCatalog>({});
	const local = chatFields();
	const effect = new Effect();
	serveExtras(
		{ out: { active: new Signal<Net.Broadcast.Producer | undefined>(net) }, catalog },
		locationFields(),
		local,
		effect,
	);
	try {
		await flush();
		for (const text of ["hi", "huh", "bye"]) {
			local.message.latest.set(text, true);
			await flush();
		}

		const extras = consumeExtras({
			out: { catalog, active: new Signal<Net.Broadcast.Consumer | undefined>(net.consume()) },
		});
		// Watch it the way the chat bubble does, so a superseded `huh` would show here.
		const seen: string[] = [];
		const watcher = new Effect();
		watcher.run((effect) => {
			const msg = effect.get(extras.chat.message.latest);
			if (msg) seen.push(msg);
		});
		try {
			await flush();
			expect(seen).toEqual(["bye"]);

			local.message.latest.set("again", true);
			await flush();
			expect(seen).toEqual(["bye", "again"]);
		} finally {
			watcher.close();
			extras.close();
		}
	} finally {
		effect.close();
		net.close();
	}
});

test("a late joiner does not replay older chat windows the publisher still holds", async () => {
	const net = new Net.Broadcast.Producer();
	const catalog = new Signal<ExtendedCatalog>({ hang: { messages: { track: Chat.TRACK } } });
	// Hang's own chat track retains no superseded window, but a peer's may.
	const track = net.createTrack(Chat.TRACK, { ...Chat.info(), maxAge: Clock.Duration.secs(60) });
	if (!track) throw new Error(`${Chat.TRACK} already exists`);
	for (const [index, text] of ["hi", "huh", "bye"].entries()) {
		track
			.appendGroup({
				payload: new TextEncoder().encode(JSON.stringify({ offset: index, records: [text] })),
				timestamp: Net.Time.Timestamp.fromMillis(index + 1),
			})
			.finish();
	}

	const extras = consumeExtras({
		out: { catalog, active: new Signal<Net.Broadcast.Consumer | undefined>(net.consume()) },
	});
	const seen: string[] = [];
	const watcher = new Effect();
	watcher.run((effect) => {
		const msg = effect.get(extras.chat.message.latest);
		if (msg) seen.push(msg);
	});
	try {
		await flush();
		expect(seen).toEqual(["bye"]);
	} finally {
		watcher.close();
		extras.close();
		track.close();
		net.close();
	}
});

test("a watcher shows only the newest chat message after a delivery gap", async () => {
	const net = new Net.Broadcast.Producer();
	const catalog = new Signal<ExtendedCatalog>({ hang: { messages: { track: Chat.TRACK } } });
	const track = net.createTrack(Chat.TRACK, Chat.info());
	if (!track) throw new Error(`${Chat.TRACK} already exists`);
	// One group per header, each at its own millisecond.
	const write = (ms: number, records: string[]) => {
		const timestamp = Net.Time.Timestamp.fromMillis(ms);
		return track.appendGroup({
			payload: new TextEncoder().encode(JSON.stringify({ offset: 0, records })),
			timestamp,
		});
	};

	const group = write(1, ["hi"]);
	const extras = consumeExtras({
		out: { catalog, active: new Signal<Net.Broadcast.Consumer | undefined>(net.consume()) },
	});
	// Watch it the way the chat bubble does, so a superseded `huh` would show here.
	const seen: string[] = [];
	const watcher = new Effect();
	watcher.run((effect) => {
		const msg = effect.get(extras.chat.message.latest);
		if (msg) seen.push(msg);
	});
	try {
		await flush();
		expect(seen).toEqual(["hi"]);

		// The group carrying `huh` never arrives; the next one restates it beside `bye`.
		group.abort();
		write(2, ["hi", "huh", "bye"]);
		await flush();
		expect(seen).toEqual(["hi", "bye"]);
	} finally {
		watcher.close();
		extras.close();
		track.close();
		net.close();
	}
});

test("chat releases timed-out and dropped groups and keeps reading on the same track", async () => {
	// The local producer's abort() only sends Cancel. Supply the failures a remote reader can see.
	const closed: string[] = [];
	const frames = [{ payload: new TextEncoder().encode(JSON.stringify({ offset: 0, records: ["back"] })) }];
	const groups = [
		...[new Net.Errors.Stream(Net.StreamCode.DeliveryTimeout), new Net.Errors.Dropped()].map((error) => ({
			readFrame: async () => {
				throw error;
			},
			close: () => closed.push(error.name),
		})),
		{ readFrame: async () => frames.shift(), close: () => closed.push("complete") },
	];
	const ordered = { nextGroup: async () => groups.shift() };
	const subscriber = { ordered: () => ordered, close: () => {} };
	const broadcast = { track: () => ({ subscribe: () => subscriber }) };
	const active = new Signal(broadcast as unknown as Net.Broadcast.Consumer);
	const catalog = new Signal<ExtendedCatalog>({ hang: { messages: { track: Chat.TRACK } } });
	const extras = consumeExtras({ out: { catalog, active } }, new Signal(true));
	try {
		await new Promise<void>((resolve) => setImmediate(resolve));
		expect(extras.chat.message.latest.peek()).toBe("back");
		expect(closed).toEqual(["Stream", "Dropped", "complete"]);
	} finally {
		extras.close();
	}
});

test("a broadcast without Hang's location, as OBS publishes, is placed locally", async () => {
	const net = new Net.Broadcast.Producer();
	const catalog = new Signal<ExtendedCatalog | undefined>(undefined);
	const extras = consumeExtras({
		out: { catalog, active: new Signal<Net.Broadcast.Consumer | undefined>(net.consume()) },
	});
	try {
		// Locked until the catalog says whether a location is coming.
		await flush();
		expect(extras.located.peek()).toBe(true);

		// A plain `.hang` catalog: media only, no `hang` section.
		catalog.set({});
		await flush();
		expect(extras.located.peek()).toBe(false);
		expect(extras.location.window.position.peek()).toBeUndefined();
		expect(extras.location.window.handle.peek()).toBeUndefined();

		catalog.set({ hang: { location: { track: "hang/location.json" } } });
		await flush();
		expect(extras.located.peek()).toBe(true);
	} finally {
		extras.close();
		net.close();
	}
});

// Serve live state from `local` and read it back the way a watcher does, on a manual clock.
function live() {
	const clock = new Manual();
	const installed = clock.install();
	const net = new Net.Broadcast.Producer();
	const catalog = new Signal<ExtendedCatalog>({});
	const local = locationFields();
	const effect = new Effect();
	serveExtras(
		{ out: { active: new Signal<Net.Broadcast.Producer | undefined>(net) }, catalog },
		local,
		chatFields(),
		effect,
	);
	const active = new Signal<Net.Broadcast.Consumer | undefined>(net.consume());
	const extras = consumeExtras({ out: { catalog, active } });
	return {
		clock,
		active,
		net,
		position: local.window.position,
		snapshot: extras.location.window.position,
		local: local.live,
		remote: extras.location.live,
		stop: () => effect.close(),
		[Symbol.dispose]: () => {
			extras.close();
			effect.close();
			net.close();
			installed.close();
		},
	};
}

test("live pointers and drags stream over datagrams and clear on release", async () => {
	using room = live();
	await flush();
	room.local.cursor.set({ x: 0.1, y: -0.2 });
	room.local.peer.set({ handle: "peer", position: { x: 0.3, y: 0.4, s: 1 } });
	await flush();
	expect(room.remote.cursor.peek()).toEqual({ x: 0.1, y: -0.2 });
	expect(room.remote.peer.peek()).toEqual({ handle: "peer", position: { x: 0.3, y: 0.4, s: 1 } });

	// Releasing sends the empty state, so viewers drop it without waiting to expire.
	room.local.cursor.set(undefined);
	room.local.peer.set(undefined);
	await flush();
	expect(room.remote.cursor.peek()).toBeUndefined();
	expect(room.remote.peer.peek()).toBeUndefined();
});

test("a still pointer repeats, and one whose sender vanishes expires", async () => {
	using room = live();
	await flush();
	room.local.window.set({ x: 0.25, y: 0.25 });
	await flush();

	// Well past the expiry, the repeats keep it alive.
	for (let i = 0; i < 8; i++) await room.clock.advance(Clock.Duration.millis(250));
	expect(room.remote.window.peek()).toEqual({ x: 0.25, y: 0.25 });

	// A sender that stops without its empty datagram, as when its tab dies.
	room.stop();
	await room.clock.advance(Clock.Duration.millis(900));
	expect(room.remote.window.peek()).toEqual({ x: 0.25, y: 0.25 });
	await room.clock.advance(Clock.Duration.millis(200));
	expect(room.remote.window.peek()).toBeUndefined();
});

test("an unsupported datagram subscription closes quietly and snapshots still move the tile", async () => {
	using errors = spyOn(console, "error");
	using recv = spyOn(Net.Datagram.Consumer.prototype, "recv");
	using close = spyOn(Net.Datagram.Consumer.prototype, "close");
	recv.mockRejectedValueOnce(new Error("transport does not support datagram tracks"));
	using room = live();
	await flush();
	expect(close).toHaveBeenCalledTimes(1);
	await room.clock.advance(Clock.Duration.millis(1));
	room.local.cursor.set({ x: 0.1, y: 0.1 });
	room.position.set({ x: 0.3, y: 0.2 });
	await flush();
	expect(room.remote.cursor.peek()).toBeUndefined();
	expect(room.snapshot.peek()).toEqual({ x: 0.3, y: 0.2 });
	expect(errors).not.toHaveBeenCalled();

	// A new active broadcast gets its own chance to carry datagrams.
	room.active.set(room.net.consume());
	await flush();
	await room.clock.advance(Clock.Duration.millis(250));
	expect(room.remote.cursor.peek()).toEqual({ x: 0.1, y: 0.1 });

	room.active.set(undefined);
	await flush();
	expect(room.remote.cursor.peek()).toBeUndefined();
});

test("live datagrams follow a new route while the watched broadcast stays active", async () => {
	const origin = new Net.Origin.Producer();
	const path = Net.Path.from("peer");
	const identity = { id: Net.Identity.random(), epoch: 0n };
	const sources: Net.Broadcast.Producer[] = [];
	const route = async (cost: bigint) => {
		const claim = origin.claim(path, { identity, cost });
		const source = new Net.Broadcast.Producer();
		sources.push(source);
		const track = source.createDatagrams("hang/live.json", { timescale: Net.Time.Timescale.MILLI });
		if (!track) throw new Error("hang/live.json already exists");
		const request = (await claim.requested().next()).value;
		if (!request) throw new Error("no request for the new route");
		request.serve(source.consume());
		return (x: number) =>
			track.write({
				timestamp: Net.Time.Timestamp.fromMillis(x),
				payload: new TextEncoder().encode(JSON.stringify({ cursor: { x, y: 0 } })),
			});
	};
	const first = route(2n);
	const watch = origin.follow(path);
	const catalog = new Signal<ExtendedCatalog>({ hang: { live: { track: "hang/live.json" } } });
	const extras = consumeExtras({ in: { origin: new Signal(origin) }, out: { active: watch.active, catalog } });
	try {
		const send = await first;
		await flush();
		const active = watch.active.peek();
		send(1);
		await flush();
		expect(extras.location.live.cursor.peek()).toEqual({ x: 1, y: 0 });

		const next = await route(1n);
		await flush();
		expect(watch.active.peek()).toBe(active);
		expect(extras.location.live.cursor.peek()).toBeUndefined();
		next(2);
		await flush();
		expect(extras.location.live.cursor.peek()).toEqual({ x: 2, y: 0 });
	} finally {
		extras.close();
		watch.close();
		origin.close();
		for (const source of sources) source.close();
	}
});

test("a malformed live datagram is dropped and later ones still arrive", async () => {
	const net = new Net.Broadcast.Producer();
	const catalog = new Signal<ExtendedCatalog>({ hang: { live: { track: "hang/live.json" } } });
	const track = net.createDatagrams("hang/live.json", { timescale: Net.Time.Timescale.MILLI });
	if (!track) throw new Error("hang/live.json already exists");
	const extras = consumeExtras({
		out: { catalog, active: new Signal<Net.Broadcast.Consumer | undefined>(net.consume()) },
	});
	// Each datagram takes a fresh key, as the publisher's do.
	let ms = 0;
	const write = (payload: Uint8Array) => track.write({ timestamp: Net.Time.Timestamp.fromMillis(++ms), payload });
	const send = (value: unknown) => write(new TextEncoder().encode(JSON.stringify(value)));
	try {
		await flush();
		send({ cursor: { x: 0.1, y: 0.1 } });
		await flush();
		// A non-finite coordinate serializes as null.
		send({ cursor: { x: Number.NaN, y: 0 } });
		write(new TextEncoder().encode("{not json"));
		await flush();
		expect(extras.location.live.cursor.peek()).toEqual({ x: 0.1, y: 0.1 });

		send({ cursor: { x: 0.2, y: -0.2 } });
		await flush();
		expect(extras.location.live.cursor.peek()).toEqual({ x: 0.2, y: -0.2 });
	} finally {
		extras.close();
		track.finish();
		net.close();
	}
});

test("a live datagram arriving after a newer one is ignored", async () => {
	const net = new Net.Broadcast.Producer();
	const catalog = new Signal<ExtendedCatalog>({ hang: { live: { track: "hang/live.json" } } });
	const track = net.createDatagrams("hang/live.json", { timescale: Net.Time.Timescale.MILLI });
	if (!track) throw new Error("hang/live.json already exists");
	const extras = consumeExtras({
		out: { catalog, active: new Signal<Net.Broadcast.Consumer | undefined>(net.consume()) },
	});
	const send = (ms: number, value: unknown) =>
		track.write({
			timestamp: Net.Time.Timestamp.fromMillis(ms),
			payload: new TextEncoder().encode(JSON.stringify(value)),
		});
	try {
		await flush();
		// The release overtakes the drag sent before it.
		send(2, {});
		send(1, { window: { x: 0.4, y: 0.4 } });
		await flush();
		expect(extras.location.live.window.peek()).toBeUndefined();

		send(3, { window: { x: 0.1, y: 0.1 } });
		await flush();
		expect(extras.location.live.window.peek()).toEqual({ x: 0.1, y: 0.1 });
	} finally {
		extras.close();
		track.finish();
		net.close();
	}
});

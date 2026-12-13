import { afterEach, beforeEach, expect, test } from "bun:test";

// Web Audio stand-ins: decoding yields a marker buffer and starting a source records it.
const started: unknown[] = [];

class FakeNode {
	connect() {}
	disconnect() {}
}

class FakeContext {
	state = "running";
	currentTime = 0;
	destination = new FakeNode();
	decodeAudioData(data: ArrayBuffer) {
		return Promise.resolve({ bytes: data.byteLength });
	}
	close() {
		return Promise.resolve();
	}
}

class FakeGain extends FakeNode {
	gain = {
		value: 1,
		cancelScheduledValues() {},
		setValueAtTime() {},
		linearRampToValueAtTime() {},
	};
}

class FakeSource extends FakeNode {
	buffer: unknown;
	constructor(_context: unknown, options: { buffer: unknown }) {
		super();
		this.buffer = options.buffer;
	}
	start() {
		started.push(this.buffer);
	}
}

const real = { fetch: globalThis.fetch };
let requests: string[] = [];
let respond: (url: string) => Response = () => new Response(new Uint8Array(8));

beforeEach(() => {
	started.length = 0;
	requests = [];
	respond = () => new Response(new Uint8Array(8));
	Object.assign(globalThis, {
		AudioContext: FakeContext,
		GainNode: FakeGain,
		AudioBufferSourceNode: FakeSource,
		fetch: (url: string) => {
			requests.push(url);
			return Promise.resolve(respond(url));
		},
	});
});

afterEach(() => {
	globalThis.fetch = real.fetch;
});

const { Sound } = await import("./sound");

test("a chime whose first load failed plays once the network recovers", async () => {
	const sound = new Sound({ enabled: true });

	respond = () => new Response("down", { status: 503 });
	await expect(sound.notification("select")).rejects.toThrow("503");
	expect(started).toHaveLength(0);

	respond = () => new Response(new Uint8Array(8));
	await sound.notification("select");
	expect(started).toHaveLength(1);
	sound.close();
});

test("a loaded chime is fetched once and reused", async () => {
	const sound = new Sound({ enabled: true });

	await sound.notification("select");
	await sound.notification("select");

	expect(requests).toEqual(["/notification/select.opus"]);
	expect(started).toHaveLength(2);
	sound.close();
});

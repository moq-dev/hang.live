import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { Signal } from "@moq/signals";
import Settings from "../../settings";
import { TTS } from "./index";

// Effects rerun on a microtask, so tests await the utterance settling, which only a cancel does, before asserting.
// Records what the TTS hands the browser's speech engine, and settles utterances only when cancelled.
class FakeSpeech {
	spoken: SpeechSynthesisUtterance[] = [];
	cancel = mock(() => {
		for (const utterance of this.spoken.splice(0)) utterance.onerror?.({} as SpeechSynthesisErrorEvent);
	});
	speak(utterance: SpeechSynthesisUtterance) {
		this.spoken.push(utterance);
	}
}

class FakeUtterance {
	rate = 1;
	volume = 1;
	onend: (() => void) | null = null;
	onerror: (() => void) | null = null;
	text: string;
	constructor(text: string) {
		this.text = text;
	}
}

let speech: FakeSpeech;
let audible: Signal<boolean>;
let tts: TTS;

beforeEach(() => {
	speech = new FakeSpeech();
	Object.assign(globalThis, { speechSynthesis: speech, SpeechSynthesisUtterance: FakeUtterance });
	Settings.audio.tts.set("low");
	Settings.audio.volume.set(1);

	audible = new Signal(true);
	const context = { state: "running" } as AudioContext;
	tts = new TTS({ context, gain: {} as AudioNode, enabled: audible });
	tts.enabled.set(true);
});

afterEach(() => tts.close());

test("speaks at half the speaker volume, like the room gain", () => {
	Settings.audio.volume.set(2);
	void tts.say("loud");
	Settings.audio.volume.set(0.5);
	void tts.say("quiet");

	expect(speech.spoken.map((u) => u.volume)).toEqual([1, 0.25]);
});

test("skips speech while muted", () => {
	audible.set(false);
	void tts.say("hello");
	expect(speech.spoken).toHaveLength(0);
});

test("muting cancels speech in progress", async () => {
	const said = tts.say("hello");
	expect(speech.cancel).not.toHaveBeenCalled();

	audible.set(false);
	await said;
	expect(speech.cancel).toHaveBeenCalledTimes(1);
});

test("disabling cancels speech in progress", async () => {
	const said = tts.say("hello");
	tts.enabled.set(false);
	await said;
	expect(speech.cancel).toHaveBeenCalledTimes(1);
});

test("switching away from browser speech cancels it", async () => {
	const said = tts.say("hello");
	Settings.audio.tts.set("none");
	await said;
	expect(speech.cancel).toHaveBeenCalledTimes(1);
});

test("closing cancels speech in progress", async () => {
	const said = tts.say("hello");
	tts.close();
	await said;
	expect(speech.cancel).toHaveBeenCalledTimes(1);
});

test("volume changes leave current speech alone", async () => {
	const said = tts.say("hello");
	Settings.audio.volume.set(0.5);
	// Mute afterwards: a cancel from the volume change would show up as a second call.
	audible.set(false);
	await said;
	expect(speech.cancel).toHaveBeenCalledTimes(1);
});

import { afterAll, expect, spyOn, test } from "bun:test";
import { isValidRoom } from "./protocol";
import { randomName, randomRoom } from "./random";

const random = spyOn(Math, "random");
afterAll(() => random.mockRestore());

// Every value `generate` returns as one of its two random draws sweeps [0, 1) while the other stays put.
function sweep(generate: () => string, draw: 0 | 1): Set<string> {
	const steps = 10_000;
	const values = new Set<string>();
	for (let i = 0; i < steps; i++) {
		const draws = [0, 0];
		draws[draw] = i / steps;
		random.mockReturnValueOnce(draws[0]).mockReturnValueOnce(draws[1]);
		values.add(generate());
	}
	return values;
}

test("random rooms are routable and rarely collide", () => {
	const adjectives = sweep(randomRoom, 0);
	const nouns = sweep(randomRoom, 1);
	for (const room of [...adjectives, ...nouns]) {
		expect(room).toMatch(/^[a-z]+-[a-z]+$/);
		expect(isValidRoom(room)).toBe(true);
	}
	// Enough pairs that two visitors starting a public room rarely land in the same one.
	expect(adjectives.size * nouns.size).toBeGreaterThanOrEqual(19_600);
});

test("random display names are two capitalized words", () => {
	for (const name of [...sweep(randomName, 0), ...sweep(randomName, 1)]) {
		expect(name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
	}
});

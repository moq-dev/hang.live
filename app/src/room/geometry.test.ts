import { expect, test } from "bun:test";
import { targetPixels } from "./geometry";

const display = { width: 1280, height: 720 };

test("an unscaled tile on a 1x display requests the source area", () => {
	expect(targetPixels(display, 1, 1, 1)).toBe(1280 * 720);
});

test("scale and zoom shrink both axes, so the area falls with their square", () => {
	expect(targetPixels(display, 0.5, 1, 1)).toBe((1280 * 720) / 4);
	expect(targetPixels(display, 1, 0.5, 1)).toBe((1280 * 720) / 4);
	expect(targetPixels(display, 0.5, 0.5, 1)).toBe((1280 * 720) / 16);
});

test("a zoomed tile requests more than the source area", () => {
	expect(targetPixels(display, 1, 2, 1)).toBe(1280 * 720 * 4);
});

test("a 2x HiDPI display quadruples the backing buffer area", () => {
	expect(targetPixels(display, 1, 1, 2)).toBe(1280 * 720 * 4);
	expect(targetPixels(display, 0.5, 1, 2)).toBe(1280 * 720);
});

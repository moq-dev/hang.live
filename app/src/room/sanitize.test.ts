import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { AVATARS } from "../random";
import { avatar, peerAvatar, peerColor } from "./sanitize";

test("every allowed avatar is bundled, and nothing else is", () => {
	const files = readdirSync(`${import.meta.dir}/../../public/avatar`).map((file) => `/avatar/${file}`);
	expect(files.sort()).toEqual([...AVATARS].sort());
});

test("only bundled avatars load", () => {
	for (const ok of ["/avatar/1.svg", "/avatar/9.svg", "/avatar/12.svg"]) {
		expect(avatar(ok)).toBe(true);
		expect(peerAvatar(ok)).toBe(ok);
	}
	for (const bad of [
		// Bundled by earlier builds, whose tabs may still be open.
		"/avatar/13.svg",
		"/avatar/50.svg",
		"/avatar/0.svg",
		"/avatar/01.svg",
		"/avatar/1.svg?size=1",
		"/avatar/../avatar/1.svg",
		"avatar/1.svg",
		"/@room",
		"https://evil.example/pixel.png",
		"//evil.example/avatar/1.svg",
		"https://lh3.googleusercontent.com/a/abc=s96-c",
		"https://hang.test@evil.example/avatar/1.svg",
		"data:image/svg+xml,<svg/>",
		"javascript:alert(1)",
		"",
	]) {
		expect(avatar(bad)).toBe(false);
		expect(peerAvatar(bad)).toBeUndefined();
	}
	expect(peerAvatar(undefined)).toBeUndefined();
});

test("a peer's color can't load a resource", () => {
	for (const color of [
		"#f0a",
		"#ff00aa80",
		"Tomato",
		"rgb(255 0 0 / 50%)",
		"oklch(0.7 0.1 200)",
		"color(display-p3 1 0 0)",
	]) {
		expect(peerColor(color)).toBe(color);
	}
	for (const color of [
		"url(https://evil.example/a.svg#p)",
		"var(--missing, url(https://evil.example/a.svg#p))",
		"rgb(from var(--missing, url(https://evil.example/a.svg#p)) r g b)",
		"env(missing, url(https://evil.example/a.svg#p))",
		"red url(https://evil.example/a.svg#p)",
		"",
		undefined,
	]) {
		expect(peerColor(color)).toBeUndefined();
	}
});

import { z } from "zod";

// Browser-safe schemas and helpers shared by the API and the app.

// The longest room name, in characters.
const ROOM_NAME_MAX = 100;
// Alphanumeric, hyphens, underscores, and dots: URL-safe, so a name needs no escaping in a path.
const ROOM_NAME_REGEX = /^[a-zA-Z0-9._-]+$/;
// The message shown for a room name `isValidRoom` rejects.
export const ROOM_NAME_ERROR = `Hang names are 1 to ${ROOM_NAME_MAX} letters, numbers, hyphens, underscores, or periods, and cannot be "." or "..".`;

// Whether a room name is routable: 1 to 100 URL-safe characters that is not a dot segment, which a relay path would normalize away.
export const isValidRoom = (name: string): boolean => {
	return name.length <= ROOM_NAME_MAX && name !== "." && name !== ".." && ROOM_NAME_REGEX.test(name);
};

// A tab's guest secret: 32 random bytes, base64url without padding.
export const secretSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Expected 32 base64url bytes");

// Encodes bytes as base64url without padding.
export function base64url(bytes: Uint8Array): string {
	return btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replace(/=+$/, "");
}

// A fresh guest secret, which only the tab that generated it should ever hold.
export function secret(): string {
	return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

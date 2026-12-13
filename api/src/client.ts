import { z } from "zod";

// Browser-safe schemas and helpers shared by the API and the app.

// Room name validation - only allows URL-safe characters
// Alphanumeric, hyphens, underscores, and dots
const ROOM_NAME_REGEX = /^[a-zA-Z0-9._-]+$/;
// The message shown for a room name `isValidRoom` rejects.
export const ROOM_NAME_ERROR = "Hang names can only contain letters, numbers, hyphens, underscores, and periods.";

// Whether a room name holds only URL-safe characters.
export const isValidRoom = (name: string): boolean => {
	return ROOM_NAME_REGEX.test(name);
};

// One literal path segment beneath guest/, never a wildcard permission.
export const guestSchema = z.string().regex(/^guest\/[^/*]+$/, "Invalid guest identity");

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

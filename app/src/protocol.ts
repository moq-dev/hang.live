// What the app and the Worker signing its relay tokens (`worker/`) agree on, safe to import from either.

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

/** What `POST /room/:room/join` takes: the tab's guest secret, without which it joins as a fresh guest. */
export interface JoinRequest {
	secret?: string;
}

/** What `POST /room/:room/join` returns: a token admitting its holder to `relay` as `path` for `lifetime` seconds. */
export interface Grant {
	relay: string;
	path: string;
	token: string;
	lifetime: number;
}

/** What `POST /room/:room/external` returns: tokens for a tool outside the browser, such as OBS. */
export interface External {
	relay: string;
	/** The fresh identity the publish token streams beneath. */
	path: string;
	publish: string;
	/** A token that only watches. */
	subscribe: string;
	lifetime: number;
}

// Encodes bytes as base64url without padding.
export function base64url(bytes: Uint8Array): string {
	return btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replace(/=+$/, "");
}

// A fresh guest secret, 32 random bytes, which only the tab that generated it should ever hold.
export function secret(): string {
	return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

// Whether `value` has the form `secret` generates.
export function isSecret(value: unknown): value is string {
	return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

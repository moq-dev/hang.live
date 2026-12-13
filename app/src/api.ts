// The `type` keyword is VERY important here
import type * as Api from "@hang/api";
import { secret } from "@hang/api/client";
import { hc } from "hono/client";

// The API's route and response types.
export type * from "@hang/api";
// The API's browser-safe schemas and helpers.
export * from "@hang/api/client";

// The API's routes, as a typed RPC client.
export const routes = hc<Api.App>(import.meta.env.VITE_API_URL);

// This tab's guest secret, held only in memory so a reload, duplicate, or opened tab never shares its identity.
const tab = secret();

// Ask for a grant to `room` as this tab's guest identity, the same one on every renewal.
export async function join(room: string, signal: AbortSignal) {
	const response = await routes.room[":room"].join.$post(
		{ param: { room }, json: { secret: tab } },
		{ init: { signal } },
	);
	if (!response.ok) throw new Error(response.statusText || `HTTP ${response.status}`);
	return await response.json();
}

import * as MoqAuth from "@moq/auth";
import { wall } from "@moq/clock";
import * as Protocol from "../src/protocol";

// Seconds a room token admits its holder; the app renews it on the live session at half of that. Short, so a leaked
// token soon stops working, yet the other half must outlast a hidden tab's timers, held back by up to a minute.
export const LIFETIME = 10 * 60;

// Seconds an external tool's tokens admit it. Longer than LIFETIME, since OBS and the CLI cannot renew and the
// relay ends a session once its token expires, yet short enough that a leaked token soon stops working.
export const EXTERNAL_LIFETIME = 4 * 60 * 60;

/** The relay tokens are signed for: its URL, the path every room lives beneath, and its secret key. */
export type Relay = Record<"RELAY_SECRET" | "RELAY_PREFIX" | "RELAY_URL", string>;

/** Answers `POST /room/:room/join` and `/room/:room/external`, or nothing for any other request. */
export async function route(request: Request, env: Relay): Promise<Response | undefined> {
	const [, name, action] = /^\/room\/([^/]+)\/(join|external)$/.exec(new URL(request.url).pathname) ?? [];
	if (request.method !== "POST" || name === undefined) return undefined;

	const room = decode(name);
	if (room === undefined || !Protocol.isValidRoom(room))
		return new Response(Protocol.ROOM_NAME_ERROR, { status: 400 });

	// Open to anyone, as joining as a fresh guest is: the identity is new, so it widens no one's grant.
	if (action === "external") return Response.json(await external(env, room));

	// Unknown fields are ignored, so a later build may send more to this one while a deploy spreads.
	const body: unknown = await request.json().catch(() => undefined);
	if (typeof body !== "object" || body === null) return new Response("Expected a JSON object", { status: 400 });
	const { secret } = body as { secret?: unknown };
	if (secret === undefined) return Response.json(await join(env, room, `guest/${crypto.randomUUID()}`));
	if (!Protocol.isSecret(secret)) return new Response("Expected a secret of 32 base64url bytes", { status: 400 });
	return Response.json(await join(env, room, await guest(secret, room)));
}

// The path segment as text, unless its escapes are malformed.
function decode(segment: string): string | undefined {
	try {
		return decodeURIComponent(segment);
	} catch {
		return undefined;
	}
}

// The guest identity a tab's secret holds in `room`: stable for that tab, unlinkable across rooms, and unguessable
// from the path, which the whole room sees.
export async function guest(secret: string, room: string): Promise<string> {
	// The secret's fixed length keeps the concatenation unambiguous.
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret + room));
	return `guest/${Protocol.base64url(new Uint8Array(digest))}`;
}

// Grants watching the whole room and publishing only beneath `path`.
export async function join(env: Relay, room: string, path: string): Promise<Protocol.Grant> {
	// Each grant is a prefix covering its path and everything beneath; "" is the whole room.
	const token = await sign(env, room, { subscribe: [""], publish: [path] }, LIFETIME);
	return { relay: relay(env, room), path, token, lifetime: LIFETIME };
}

// Mints an identity no participant holds, so the publish token can never stream as anyone else.
// Uncapped like a participant's: the released relay refuses a grant with a `rate` over WebSocket, OBS's fallback.
async function external(env: Relay, room: string): Promise<Protocol.External> {
	const path = `external/${crypto.randomUUID()}`;
	return {
		relay: relay(env, room),
		path,
		publish: await sign(env, room, { publish: [path] }, EXTERNAL_LIFETIME),
		subscribe: await sign(env, room, { subscribe: [""] }, EXTERNAL_LIFETIME),
		lifetime: EXTERNAL_LIFETIME,
	};
}

// The room's URL. The token rides apart from it, so the app can replace the token without redialing.
function relay(env: Relay, room: string): string {
	return new URL(`${env.RELAY_PREFIX}/${room}`, env.RELAY_URL).href;
}

async function sign(
	env: Relay,
	room: string,
	grants: Pick<MoqAuth.Claims, "publish" | "subscribe">,
	lifetime: number,
): Promise<string> {
	const expires = Math.floor(wall().asUnixMillis() / 1000) + lifetime;
	const key = MoqAuth.Key.parse(env.RELAY_SECRET);
	return await MoqAuth.Key.sign(key, { root: `${env.RELAY_PREFIX}/${room}`, ...grants, expires });
}

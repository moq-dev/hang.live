import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { arrayBuffer } from "node:stream/consumers";
import type { Connect, Plugin } from "vite";
import type * as Room from "../worker/room";

/** Run the Worker's room routes inside the Bun-hosted Vite server. */
export function roomTokens(env: Record<string, string | undefined> = process.env, keyPath?: string): Plugin {
	return {
		name: "room-tokens",
		configureServer(server) {
			const {
				root,
				server: { https },
			} = server.config;
			const { vars } = Bun.JSONC.parse(readFileSync(resolve(root, "wrangler.jsonc"), "utf8")) as {
				vars?: { RELAY_URL?: string; RELAY_PREFIX?: string };
			};
			const key = keyPath ?? resolve(root, "../dev/root.jwk");
			const relayUrl = env.RELAY_URL ?? vars?.RELAY_URL;
			const relayPrefix = env.RELAY_PREFIX ?? vars?.RELAY_PREFIX;
			if (relayUrl === undefined || relayPrefix === undefined) {
				throw new Error("wrangler.jsonc must define RELAY_URL and RELAY_PREFIX");
			}
			const relay: Room.Relay = {
				RELAY_URL: relayUrl,
				RELAY_PREFIX: relayPrefix,
				// Only a valid token request needs a key. Pick up `just dev auth-key` without restarting Vite.
				get RELAY_SECRET() {
					return env.RELAY_SECRET ?? readFileSync(key, "utf8");
				},
			};

			async function route(req: Connect.IncomingMessage) {
				const headers = new Headers();
				for (let i = 0; i < req.rawHeaders.length; i += 2) {
					headers.append(req.rawHeaders[i], req.rawHeaders[i + 1]);
				}
				const request = new Request(
					`${https ? "https" : "http"}://${req.headers.host ?? "localhost"}${req.url ?? "/"}`,
					{
						method: req.method,
						headers,
						body: await arrayBuffer(req),
					},
				);
				const room = (await server.ssrLoadModule("/worker/room.ts")) as typeof Room;
				return room.route(request, relay);
			}

			server.middlewares.use((req, res, next) => {
				if (req.method !== "POST" || !req.url?.startsWith("/room/")) return next();
				void route(req)
					.then(async (response) => {
						if (!response) return next();
						res.writeHead(response.status, Object.fromEntries(response.headers));
						res.end(new Uint8Array(await response.arrayBuffer()));
					})
					.catch((error) => {
						if (error.code !== "ENOENT" || error.path !== key) return next(error);
						res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
						res.end("Missing relay signing key. Run `just dev auth-key`.\n");
					});
			});
		},
	};
}

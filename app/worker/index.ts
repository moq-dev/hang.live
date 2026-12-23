import * as Room from "./room";

interface Env extends Room.Relay {
	ASSETS: { fetch(request: Request): Promise<Response> };
}

/** The Worker handler that wrangler.jsonc deploys: the room-token routes, ahead of the built app. */
export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		return (await Room.route(request, env)) ?? env.ASSETS.fetch(request);
	},
};

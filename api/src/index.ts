import { Hono } from "hono";
import * as Health from "./health";
import * as Room from "./room";
import * as rpc from "./rpc";

const app = new Hono<{ Bindings: Env }>().use(rpc.withCors).route("/health", Health.router).route("/room", Room.router);

/** The API's routes as a type, which the app's Hono RPC client is built from. */
export type App = typeof app;

/** The Worker handler that wrangler.jsonc deploys. */
export default app satisfies ExportedHandler<Env>;

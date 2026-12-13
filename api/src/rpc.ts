// Helpers to make Hono RPC a little bit easier.

import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { createMiddleware } from "hono/factory";
import type { z } from "zod";

// A router whose handlers see the Worker's env.
export function router() {
	return new Hono<{ Bindings: Env }>();
}

// Allows requests from the app's origin only.
export const withCors = createMiddleware<{
	Bindings: Env;
}>(async (c, next) => {
	const corsMiddleware = cors({
		origin: c.env.APP_URL,
		allowMethods: ["GET", "POST", "OPTIONS"],
		// Tabs signed in on a build with accounts still send Authorization; the join route ignores it.
		allowHeaders: ["Content-Type", "Authorization"],
	});

	return corsMiddleware(c, next);
});

// Validates the JSON body against `schema`.
export function withJson<T extends z.ZodType>(schema: T) {
	return zValidator("json", schema);
}

// Validates the path parameters against `schema`.
export function withParam<T extends z.ZodType>(schema: T) {
	return zValidator("param", schema);
}

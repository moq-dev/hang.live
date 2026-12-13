import * as rpc from "./rpc";

// Routes under /health, reporting that the API is up and which Worker version answered.
export const router = rpc.router().get("/", async (c) => {
	return c.json({
		status: "ok",
		timestamp: new Date().toISOString(),
		version: c.env.VERSION.id,
	});
});

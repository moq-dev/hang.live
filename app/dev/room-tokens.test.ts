import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Auth from "@moq/auth";
import { createServer, type ViteDevServer } from "vite";
import { type External, type Grant, ROOM_NAME_ERROR, secret } from "../src/protocol";
import { guest } from "../worker/room";
import { roomTokens } from "./room-tokens";

let server: ViteDevServer;
let directory: string;

afterEach(async () => {
	await server?.close();
	rmSync(directory, { recursive: true, force: true });
});

async function start(env = {}) {
	directory = mkdtempSync(join(tmpdir(), "hang-vite-"));
	const keyPath = join(directory, "root.jwk");
	server = await createServer({
		configFile: false,
		root: join(import.meta.dir, ".."),
		cacheDir: directory,
		optimizeDeps: { noDiscovery: true },
		server: { host: "127.0.0.1", port: 0, hmr: false },
		plugins: [
			roomTokens(env, keyPath),
			{
				name: "fallthrough",
				configureServer(vite) {
					vite.middlewares.use((_req, res) => {
						res.end("next");
					});
				},
			},
		],
	});
	await server.listen();
	const request = (path: string, init?: RequestInit) => fetch(new URL(path, server.resolvedUrls?.local[0]), init);
	return { request, keyPath };
}

test("join signs the submitted identity after the local key becomes available", async () => {
	const { request, keyPath } = await start();
	const tab = secret();
	const joinRoom = () => request("/room/friends/join?x=1", { method: "POST", body: JSON.stringify({ secret: tab }) });
	const missing = await joinRoom();
	expect(missing.status).toBe(503);
	expect(missing.headers.get("content-type")).toStartWith("text/plain");
	expect(await missing.text()).toContain("just dev auth-key");

	const key = await Auth.Key.generate("HS256");
	writeFileSync(keyPath, JSON.stringify(key));
	const response = await joinRoom();
	expect(response.status).toBe(200);
	expect(response.headers.get("content-type")).toStartWith("application/json");
	const grant: Grant = await response.json();
	expect(grant.path).toBe(await guest(tab, "friends"));
	expect(grant.relay).toBe("http://localhost:4443/demo/friends");
	expect((await Auth.Key.verify(key, grant.token)).root).toBe("demo/friends");
});

test("a bodyless external POST uses the configured relay and signing key", async () => {
	const key = await Auth.Key.generate("HS256");
	const { request } = await start({
		RELAY_URL: "https://relay.example",
		RELAY_PREFIX: "custom",
		RELAY_SECRET: JSON.stringify(key),
	});
	const response = await request("/room/tools/external", { method: "POST" });
	expect(response.status).toBe(200);
	const external: External = await response.json();
	expect(external.relay).toBe("https://relay.example/custom/tools");
	for (const token of [external.publish, external.subscribe]) {
		expect((await Auth.Key.verify(key, token)).root).toBe("custom/tools");
	}
});

test("the Worker rejects invalid rooms and leaves other requests to Vite without needing a key", async () => {
	const { request } = await start();
	const invalid = await request("/room/bad%20room/join", { method: "POST", body: "{}" });
	expect(invalid.status).toBe(400);
	expect(await invalid.text()).toBe(ROOM_NAME_ERROR);
	expect(await (await request("/assets/app.js")).text()).toBe("next");
	expect(await (await request("/room/friends/join")).text()).toBe("next");
	expect(await (await request("/room/friends/other", { method: "POST" })).text()).toBe("next");
});

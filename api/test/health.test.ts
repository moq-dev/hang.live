import { expect, test } from "bun:test";
import * as Health from "../src/health";

async function version(id: string) {
	const env = { VERSION: { id, tag: "", timestamp: "" } } as unknown as Env;
	const res = await Health.router.request("/", {}, env);
	expect(res.status).toBe(200);
	const body = (await res.json()) as { status: string; version: string };
	expect(body.status).toBe("ok");
	return body.version;
}

test("reports the deployed Worker version ID", async () => {
	expect(await version("2b9b1f2e-6a0c-4c6e-9a51-0d6f3c1f0b7a")).toBe("2b9b1f2e-6a0c-4c6e-9a51-0d6f3c1f0b7a");
});

test("reports dev when wrangler dev leaves the version ID empty", async () => {
	expect(await version("")).toBe("dev");
});

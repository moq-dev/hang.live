import { afterEach, expect, spyOn, test } from "bun:test";
import * as Api from "./api";
import { ROOM_NAME_ERROR } from "./protocol";

const fetched = spyOn(globalThis, "fetch");
afterEach(() => fetched.mockReset());

// The message a call fails with when the Worker answers with `body` as `type`.
async function failure(body: string, type: string, init: ResponseInit): Promise<string> {
	fetched.mockResolvedValueOnce(new Response(body, { ...init, headers: { "content-type": type } }));
	const error = await Api.external("friends").then(
		() => undefined,
		(error: unknown) => error,
	);
	if (!(error instanceof Error)) throw new Error("expected the call to fail");
	return error.message;
}

test("a refused call fails with the Worker's own explanation, whether or not HTTP names the status", async () => {
	for (const statusText of ["Bad Request", ""]) {
		const init = { status: 400, statusText };
		expect(await failure(ROOM_NAME_ERROR, "text/plain;charset=UTF-8", init)).toBe(ROOM_NAME_ERROR);
		expect(await failure("Expected a JSON object\n", "text/plain", init)).toBe("Expected a JSON object");
	}
});

test("an error page or an empty body leaves only the status to show", async () => {
	const page = "<!DOCTYPE html><h1>Worker threw exception</h1>";
	const named = { status: 500, statusText: "Internal Server Error" };
	expect(await failure(page, "text/html; charset=UTF-8", named)).toBe("Internal Server Error");
	expect(await failure(page, "text/html; charset=UTF-8", { status: 500 })).toBe("HTTP 500");
	expect(await failure(" \n", "text/plain", { status: 502 })).toBe("HTTP 502");
});

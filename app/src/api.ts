import * as Protocol from "./protocol";

// This tab's guest secret, held only in memory so a reload, duplicate, or opened tab never shares its identity.
const tab = Protocol.secret();

// Ask for a grant to `room` as this tab's guest identity, the same one on every renewal.
export async function join(room: string, signal: AbortSignal): Promise<Protocol.Grant> {
	const body: Protocol.JoinRequest = { secret: tab };
	return await post(`/room/${room}/join`, {
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
		signal,
	});
}

// Mint tokens for a tool outside the browser to stream into or watch `room`.
export async function external(room: string): Promise<Protocol.External> {
	return await post(`/room/${room}/external`);
}

// Call the Worker that served this page. A response is typed, not checked, since both ship together.
async function post<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(path, { ...init, method: "POST" });
	if (!response.ok) throw new Error(await failure(response));
	return await response.json();
}

// Why a request failed: the Worker explains itself in plain text, while an HTML body is Cloudflare's own error page.
async function failure(response: Response): Promise<string> {
	const plain = response.headers.get("content-type")?.startsWith("text/plain");
	const explanation = plain ? (await response.text()).trim() : "";
	return explanation || response.statusText || `HTTP ${response.status}`;
}

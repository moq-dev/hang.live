// Waits until a URL answers with a file's exact bytes from everywhere this machine reaches, as `just ship` needs
// before it publishes a page naming a new asset: bun scripts/spread.ts <url> <file> [seconds before giving up]
//
// Cloudflare gives no signal that a deployment finished spreading, and until then the machines of even one location
// answer from the old and new versions side by side. Each request opens its own connection, so it can reach another
// machine, and one stale answer restarts the count.

// Answers in a row that must match: if 5% still came from the old version, 100 would all match under 1% of the time.
const STREAK = 100;
// Requests in flight at once, few enough that Cloudflare does not reset them as a flood.
const PARALLEL = 4;
// Cloudflare documents "a few seconds", but new.hang.live took up to 56 s, so by default allow several times that.
const [url, path, seconds = "300"] = process.argv.slice(2);
const DEADLINE = Number(seconds) * 1000;
if (!url || !path) throw new Error("usage: bun scripts/spread.ts <url> <file> [seconds]");
const expected = await Bun.file(path).bytes();

const start = performance.now();
let streak = 0;
let stale = 0;
let last = "";

// Why the site's answer is not the expected file, if it is not.
async function mismatch(): Promise<string | undefined> {
	try {
		const response = await fetch(url as string, { keepalive: false, signal: AbortSignal.timeout(10_000) });
		const body = await response.bytes();
		if (response.ok && Buffer.compare(body, expected) === 0) return undefined;
		return `HTTP ${response.status}, ${response.headers.get("content-type")}, ${body.length} bytes`;
	} catch (error) {
		return String(error);
	}
}

async function poll(): Promise<void> {
	while (streak < STREAK && performance.now() - start < DEADLINE) {
		const reason = await mismatch();
		if (reason === undefined) {
			streak++;
			continue;
		}
		streak = 0;
		stale++;
		last = reason;
		await Bun.sleep(500);
	}
}

await Promise.all(Array.from({ length: PARALLEL }, poll));
const took = Math.round((performance.now() - start) / 1000);
if (streak < STREAK) {
	console.error(`${url} still did not always serve ${path} after ${took} s; last other answer: ${last}`);
	process.exit(1);
}
console.info(`${url} serves ${path} everywhere this machine reaches (${took} s, ${stale} stale answers)`);

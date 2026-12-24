// Joins a deployed hang.live from two headless Chromium pages with fake cameras and checks that each
// lists the other by name, reading only what the shipped page shows: A starts the room from the landing page and
// B opens its link, as a second tab would. Run it as `just smoke <origin>`.
import * as Playwright from "playwright";
import { isRenderError } from "./console.ts";

const target = process.argv[2];
if (!target) throw new Error("usage: bun test/smoke.ts <origin> [index.html], such as https://hang.live");
const origin = new URL(target);
// A just-deployed build's exact page, which the single-page fallback serves for the room: while Cloudflare
// propagates a deploy, a page may still come from the previous build, which must not stand in for this one.
const expected = process.argv[3] ? await Bun.file(process.argv[3]).text() : undefined;

// A fresh room under a prefix kept for the smoke, so neither a visitor nor an overlapping run changes who is in it.
// Rooms are not stored and each tab joins as its own `guest/` path, so a run leaves nothing behind.
const room = `hang-smoke-${crypto.randomUUID()}`;
const url = new URL(`/@${room}`, origin);
const TIMEOUT = 30_000;
// How long a page may take to be this build's: `just ship` already waited for the deploy to spread, so only a
// machine it did not reach is still on the previous one.
const PROPAGATION = 30_000;

// Whether a page signs through api.hang.live, as only builds up to 2026-12-23 do, which also predate the list of names.
// Delete this and what reads it with that API: quest/m2/merge-api-into-app-worker.md.
let legacy = false;

const errors: string[] = [];
let current = "start";
// Each page's recent console output and what it shows, printed when a step fails.
const opened: { name: string; page: Playwright.Page; console: string[] }[] = [];

async function step<T>(name: string, run: () => Promise<T>): Promise<T> {
	current = name;
	const start = performance.now();
	const result = await run();
	if (errors.length) throw new Error(`page errors:\n${errors.join("\n")}`);
	console.info(`ok: ${name} (${Math.round(performance.now() - start)} ms)`);
	return result;
}

// Opens `target`, the landing page or the room's join screen, as a guest with a known name.
async function open(browser: Playwright.Browser, name: string, target: URL): Promise<Playwright.Page> {
	// SwiftShader draws the full-page canvas on the CPU every frame, so keep it small for a CI runner.
	const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
	page.setDefaultTimeout(TIMEOUT);
	const log: string[] = [];
	opened.push({ name, page, console: log });
	page.on("pageerror", (error) => {
		errors.push(`${name}: ${error.message}`);
		log.push(`pageerror: ${error.message}`);
	});
	page.on("console", (message) => {
		if (isRenderError(message.text())) errors.push(`${name}: ${message.text()}`);
		log.push(`${message.type()}: ${message.text()}`);
		if (log.length > 100) log.shift();
	});
	await page.addInitScript((name) => {
		// A returning guest's saved name, so the other page can tell this one apart.
		localStorage.setItem("settings.account.name", name);
	}, name);
	// `just ship` smokes the live page on a Version URL, whose origin api.hang.live refuses, so ask as hang.live's page would.
	await page.route("https://api.hang.live/**", async (route) => {
		legacy = true;
		const response = await route.fetch({ headers: { ...route.request().headers(), origin: "https://hang.live" } });
		await route.fulfill({
			response,
			headers: { ...response.headers(), "access-control-allow-origin": origin.origin },
		});
	});
	let stale: Error | undefined;
	if (expected !== undefined) {
		// A location can serve either build until the deploy reaches all of its machines, so refetch the page
		// until it is this build's before the browser loads it.
		await page.route(target.href, async (route) => {
			const deadline = performance.now() + PROPAGATION;
			for (;;) {
				const response = await route.fetch();
				// Less the line where Cloudflare's Web Analytics inserts its beacon into pages served to browsers.
				const served = (await response.text())
					.split("\n")
					.filter(
						(line) => !line.startsWith('<script type="module" src="https://static.cloudflareinsights.com/'),
					)
					.join("\n");
				if (served === expected) return route.fulfill({ response });
				if (performance.now() > deadline) {
					stale = new Error(`${name} was served a page other than ${process.argv[3]} for 30 s`);
					return route.abort();
				}
				await Bun.sleep(500);
			}
		});
	}
	await page.goto(target.href, { timeout: PROPAGATION + TIMEOUT }).catch((error) => {
		throw stale ?? error;
	});
	return page;
}

// Starts the room from the landing page by name, then turns the camera on from the room's publish menu,
// which the small viewport collapses.
async function start(page: Playwright.Page): Promise<void> {
	await page.getByRole("textbox", { name: "Room name", exact: true }).fill(room);
	await page.getByRole("button", { name: "Join", exact: true }).click();
	await page.waitForURL(url.href);
	await page.getByRole("textbox", { name: "Chat message", exact: true }).waitFor();
	await page.getByRole("button", { name: "Open publish menu", exact: true }).click();
	await page.getByRole("switch", { name: "Toggle camera", exact: true }).click();
	await page.locator('[role="switch"][aria-label="Toggle camera"][data-state="live"]').waitFor();
}

// Turns the camera on from the join screen, then joins once the page reached the relay.
async function join(page: Playwright.Page): Promise<void> {
	await page.getByRole("switch", { name: "Toggle camera", exact: true }).click();
	await page.locator('[role="switch"][aria-label="Toggle camera"][data-state="live"]').waitFor();
	// The button stays disabled until the Worker granted a token and the relay connection is up.
	await page.getByRole("button", { name: "Join", exact: true }).click();
	await page.getByRole("textbox", { name: "Chat message", exact: true }).waitFor();
}

// Waits until the room's screen-reader list names `other` and nobody else.
async function lists(page: Playwright.Page, other: string): Promise<void> {
	if (legacy) return await page.getByText(other, { exact: true }).first().waitFor();
	const others = page.getByRole("list", { name: "Others in this hang", exact: true }).getByRole("listitem");
	await others.and(page.getByText(other, { exact: true })).waitFor();
	const names = await others.allTextContents();
	if (names.length !== 1) throw new Error(`expected only ${other} in the room, got ${names.join(", ")}`);
}

const browsers: Playwright.Browser[] = [];

// Each page gets its own Chromium: pages of one browser share its one GPU process, where SwiftShader queues
// B's synchronous WebGL setup behind A's frames for long enough to time out B's first steps.
async function launch(): Promise<Playwright.Browser> {
	const browser = await Playwright.chromium.launch({
		channel: "chromium",
		headless: true,
		args: [
			"--use-fake-device-for-media-stream",
			"--use-fake-ui-for-media-stream",
			"--autoplay-policy=no-user-gesture-required",
			"--use-angle=swiftshader",
			"--enable-unsafe-swiftshader",
		],
	});
	browsers.push(browser);
	return browser;
}

console.info(`smoke: ${url.href}`);
try {
	const chromiumA = await step("launch A's Chromium", launch);
	const a = await step("A opens the landing page", () => open(chromiumA, "Smoke A", new URL("/", origin)));
	await step("A starts the room with its camera on", () => start(a));
	// The room plays this on joining only if its audio already runs, a race, so decode it directly:
	// a deploy from a checkout without Git LFS content serves a pointer file in its place.
	await step("the join sound decodes", () =>
		// evaluate() takes no timeout, so bound the download, body included.
		a.evaluate(async (timeout) => {
			const response = await fetch("/notification/select.opus", { signal: AbortSignal.timeout(timeout) });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(await response.arrayBuffer());
		}, TIMEOUT),
	);
	const chromiumB = await step("launch B's Chromium", launch);
	const b = await step("B opens the room's link", () => open(chromiumB, "Smoke B", url));
	await step("B's join screen lists A", async () => {
		await b.getByRole("heading", { name: "Hanging Now (1)", exact: true }).waitFor();
		await b.getByRole("main").getByText("Smoke A", { exact: true }).waitFor();
	});
	await step("B joins with its camera on", () => join(b));
	await step("A and B each list the other by name", async () => {
		await Promise.all([lists(a, "Smoke B"), lists(b, "Smoke A")]);
	});
	console.info("smoke passed");
} catch (error) {
	console.error(`smoke failed at step "${current}" on ${url.href}`);
	console.error(error);
	for (const { name, page, console: log } of opened) {
		console.error(`\n${name} console:\n${log.join("\n")}`);
		console.error(`\n${name} shows:\n${await page.locator("body").ariaSnapshot().catch(String)}`);
	}
	process.exitCode = 1;
} finally {
	await Promise.all(browsers.map((browser) => browser.close()));
}

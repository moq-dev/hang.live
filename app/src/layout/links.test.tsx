import { expect, test } from "bun:test";
import { createRouter, memoryHistory } from "@solidjs/router";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { RoomNav } from "./app";
import Web from "./web";

test("each icon link has an explicit name, and the footer links to the privacy policy", () => {
	const Router = createRouter({
		history: memoryHistory("/@room"),
		routes: [{ path: "/@room", component: RoomNav }],
	});
	const dispose = render(
		() => (
			<Web>
				<Router />
			</Web>
		),
		document.body,
	);
	try {
		flush();
		const name = (selector: string) => document.querySelector(selector)?.getAttribute("aria-label");
		expect(name('footer a[href*="discord.gg"]')).toBe("Join Discord");
		expect(name('footer a[href*="github.com"]')).toBe("Source on GitHub");
		expect(name('footer a[href^="mailto:"]')).toBe("Email us");
		expect(name('nav a[href="/"]')).toBe("Leave room");
		expect(document.querySelector('footer a[href="/privacy"]')?.textContent).toBe("Privacy");
	} finally {
		dispose();
	}
});

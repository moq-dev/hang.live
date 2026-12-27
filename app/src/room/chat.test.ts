import { expect, test } from "bun:test";
import * as Clock from "@moq/clock";
import { Manual } from "@moq/clock/test";
import { Signal } from "@moq/signals";
import type { Broadcast } from "./broadcast";
import { Chat, text } from "./chat";
import { chatFields } from "./metadata";

test("chat messages render as text, never markup", () => {
	for (const msg of [
		'<img src="https://evil.example/pixel.png">',
		"![x](https://evil.example/pixel.png)",
		'<a href="javascript:alert(1)">x</a>',
		"**bold** <script>alert(1)</script>",
	]) {
		const node = text(msg);
		expect(node.textContent).toBe(msg);
		expect(node.children.length).toBe(0);
	}
});

test("only incoming chat announces a sender and message together", async () => {
	const clock = new Manual();
	const installed = clock.install();
	const settle = () => clock.advance(Clock.Duration.ZERO);
	const name = new Signal<string | undefined>("Ada");
	const message = new Signal<HTMLElement | undefined>(undefined);
	const bubble = (role: "watch" | "publish") =>
		new Chat({
			path: "guest/123456789/camera.hang",
			source: { role, user: { name }, chat: chatFields() },
			message: role === "watch" ? message : new Signal(text("My own chat")),
			overlay: () => () => {},
		} as unknown as Broadcast);
	const local = bubble("publish");
	const remote = bubble("watch");
	try {
		await settle();
		expect(document.body.textContent).toContain("My own chat");
		const live = document.querySelectorAll("[aria-live]");
		expect(live.length).toBe(1);
		const region = live[0];
		expect(region?.getAttribute("aria-live")).toBe("polite");
		expect(region?.getAttribute("aria-atomic")).toBe("true");
		expect(region?.textContent).toBe("");
		message.set(text("Hello"));
		await settle();
		expect(region?.textContent).toBe("Ada: Hello");
		name.set(undefined);
		await settle();
		expect(region?.textContent).toBe("Ada: Hello");
		message.set(text("Again"));
		await settle();
		expect(region?.textContent).toBe("guest/12345678: Again");
	} finally {
		remote.close();
		local.close();
		installed.close();
	}
});

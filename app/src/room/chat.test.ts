import { expect, test } from "bun:test";
import { text } from "./chat";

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

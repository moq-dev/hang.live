import { expect, mock, test } from "bun:test";
import { Signal } from "@moq/signals";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";

// Exercise the real account page with the save request held open by the test.
const saved = { name: "Alice", avatar: "/avatar/saved.png" };
let finishSave: (() => void) | undefined;
let avatars = 0;
// The avatar the page previews, from its Local.
let preview: Signal<string | undefined> | undefined;

mock.module("./api", () => ({
	avatarTypes: ["image/png"],
	nameSchema: { safeParse: () => ({ success: true }) },
	randomAvatar: () => `/avatar/random-${++avatars}.png`,
	randomName: () => "Bob",
	client: {
		authenticated: new Signal(true),
		logout: () => {},
		routes: {
			account: {
				info: {
					$get: async () => ({
						ok: true,
						json: async () => ({ name: "Alice", avatar: "/avatar/initial.png" }),
					}),
					$put: async () => {
						await new Promise<void>((resolve) => {
							finishSave = resolve;
						});
						return { ok: true, json: async () => saved };
					},
				},
			},
		},
	},
}));
mock.module("./settings", () => ({
	default: { account: { name: new Signal(undefined), avatar: new Signal(undefined) } },
}));
mock.module("./components/another-one", () => ({ default: () => null }));
mock.module("./components/gradient", () => ({ default: () => "gray" }));
mock.module("./components/login", () => ({ default: () => null }));
mock.module("./components/profile", () => ({ default: () => null }));
mock.module("./layout/web", () => ({ default: (props: { children: JSX.Element }) => props.children }));
mock.module("./room/local", () => ({
	Local: class {
		readonly name: Signal<string | undefined>;
		readonly avatar: Signal<string | undefined>;
		constructor(props: { name: Signal<string | undefined>; avatar: Signal<string | undefined> }) {
			this.name = props.name;
			this.avatar = props.avatar;
			preview = this.avatar;
		}
		close() {}
	},
}));
const { Account } = await import("./account");

async function flush() {
	for (let i = 0; i < 50; i++) await Promise.resolve();
}

function button(element: HTMLElement, text: string): HTMLButtonElement {
	const found = [...element.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
	if (!found) throw new Error(`Missing ${text} button`);
	return found;
}

test("an avatar picked while a save is in flight survives the save finishing", async () => {
	const element = document.createElement("div");
	document.body.append(element);
	const dispose = render(Account, element);
	await flush();

	button(element, "Random").click();
	button(element, "Save").click();
	await flush();
	// Pick another avatar before the API answers the first one.
	button(element, "Random").click();
	finishSave?.();
	await flush();

	// The newer pick is still an unsaved change, rather than replaced by the saved avatar.
	expect(preview?.peek()).toBe("/avatar/random-2.png");
	expect(element.textContent).toContain("Unsaved changes");
	expect(element.textContent).toContain("Changes saved");
	expect(button(element, "Save").disabled).toBe(false);

	dispose();
	element.remove();
});

import { GlobalRegistrator } from "@happy-dom/global-registrator";
import * as Solid from "@solidjs/compiler";
import * as Bun from "bun";

GlobalRegistrator.register();

// Match Vite's Solid JSX transform while running component tests in Bun.
await Bun.plugin({
	name: "solid-test",
	setup(build) {
		build.onLoad({ filter: /\.tsx$/ }, async ({ path }) => {
			const { code } = Solid.transform(await Bun.file(path).text(), { filename: path });
			// The compiler only lowers JSX, leaving the types to Bun.
			return { contents: code, loader: "ts" };
		});

		// MoQ's `?worklet` imports are a Vite transform; tests never start a worklet, so stub its URL.
		build.onResolve({ filter: /\?worklet$/ }, ({ path }) => ({ path, namespace: "worklet" }));
		build.onLoad({ filter: /.*/, namespace: "worklet" }, () => ({
			contents: 'export default async () => "blob:test-worklet";',
			loader: "js",
		}));
	},
});

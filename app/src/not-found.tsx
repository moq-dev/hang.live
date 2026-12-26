import type { JSX } from "@solidjs/web";
import Layout from "./layout/web";

// The 404 page.
export function NotFound(): JSX.Element {
	return (
		<Layout>
			<h1 class="text-4xl font-bold mb-4">404</h1>
			<p>Oops! This page doesn't exist.</p>
			<p>
				<a href="/" class="underline">
					Go back home
				</a>
			</p>
		</Layout>
	);
}

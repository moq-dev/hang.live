import { adjectives, animals, uniqueNamesGenerator } from "unique-names-generator";

// The avatars the app bundles, in `app/public/avatar/`.
export const AVATARS: readonly string[] = Array.from({ length: 12 }, (_, i) => `/avatar/${i + 1}.svg`);

// One of the app's bundled avatars.
export function randomAvatar(): string {
	return AVATARS[Math.floor(Math.random() * AVATARS.length)];
}

// A random two-word display name, such as "Brave Otter".
export function randomName(): string {
	return uniqueNamesGenerator({
		dictionaries: [adjectives, animals],
		separator: " ",
		style: "capital",
	});
}

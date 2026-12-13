import { adjectives, animals, uniqueNamesGenerator } from "unique-names-generator";

// One of the app's bundled default avatars.
export function randomAvatar(): string {
	const index = Math.floor(Math.random() * 50) + 1;
	return `/avatar/${index}.svg`;
}

// A random two-word display name, such as "Brave Otter".
export function randomName(): string {
	return uniqueNamesGenerator({
		dictionaries: [adjectives, animals],
		separator: " ",
		style: "capital",
	});
}

import { adjectives, animals, uniqueNamesGenerator } from "unique-names-generator";

const avatars = Array.from({ length: 50 }, (_, i) => `/avatar/${i + 1}.svg`);

// Pick a bundled avatar, excluding the requested and saved paths if they failed to load.
export function randomAvatar(requested?: string, saved?: string): string {
	const choices = avatars.filter((path) => path !== requested && path !== saved);
	return choices[Math.floor(Math.random() * choices.length)];
}

// A random two-word display name, such as "Brave Otter".
export function randomName(): string {
	return uniqueNamesGenerator({
		dictionaries: [adjectives, animals],
		separator: " ",
		style: "capital",
	});
}

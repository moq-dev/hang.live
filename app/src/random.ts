// Any adjective pairs with any noun, as both a display name and a room name, so every word is lowercase letters.
const ADJECTIVES = words(`
	able agile airy alert amber ample apt arctic astute autumn balmy bold bouncy brave breezy bright brisk bubbly
	calm candid careful caring casual cheerful chill classic clever cool coral cosmic cozy crafty crisp curious
	dapper daring dazzling deft diligent dreamy dynamic eager early earnest electric elegant epic fair famous
	fancy fearless festive fluffy focused fond free fresh friendly frosty funky fuzzy gallant generous gentle giant
	gifted glad gleaming golden graceful grand grateful groovy handy happy hardy hearty helpful heroic honest hopeful
	humble icy ideal jazzy jolly joyful keen kind lively loyal lucky lunar magic majestic mellow merry mighty mindful
	misty modest musical neat neon nifty nimble noble patient peaceful peppy placid playful polite proud quick quiet
	quirky radiant rapid retro robust rustic serene shiny silver sleek smart smooth snappy snowy solar sparkly spry
	steady stellar sturdy sunny swift tidy tranquil upbeat valiant velvet vivid warm wild wise witty zesty zippy
`);
const NOUNS = words(`
	albatross alpaca antelope armadillo axolotl badger barracuda bat bear bee beetle bison bobcat buffalo butterfly
	camel canary capybara caribou cat chameleon cheetah chickadee chinchilla chipmunk cicada clownfish cobra condor
	corgi coyote crab crane cricket crow deer dingo dolphin dove dragonfly duck eagle echidna egret elephant elk emu
	falcon ferret finch firefly flamingo fox frog gazelle gecko gerbil giraffe goldfish goose grouse hamster hare
	hawk hedgehog heron hornet horse hummingbird husky ibex ibis iguana impala jackal jaguar jay jellyfish kangaroo
	kestrel kingfisher kiwi koala ladybug lark lemming lemur leopard lion lizard llama lobster lynx macaw magpie
	manatee mantis marlin marmot marten meerkat mole mongoose moose moth narwhal newt nightingale ocelot octopus orca
	oriole osprey ostrich otter owl panda panther parrot peacock pelican penguin pheasant platypus porcupine possum
	puffin puma quail quokka rabbit raccoon raven robin salamander salmon seahorse seal sparrow squid squirrel
	starfish stingray stork swan tapir tiger toucan trout turtle wallaby walrus whale wolf wombat woodpecker yak zebra
`);

function words(list: string): string[] {
	return list.trim().split(/\s+/);
}

function pick(list: readonly string[]): string {
	return list[Math.floor(Math.random() * list.length)];
}

// The avatars the app bundles, in `app/public/avatar/`.
export const AVATARS: readonly string[] = Array.from({ length: 12 }, (_, i) => `/avatar/${i + 1}.svg`);

// Pick a bundled avatar, excluding the requested and saved paths if they failed to load.
export function randomAvatar(requested?: string, saved?: string): string {
	const choices = AVATARS.filter((path) => path !== requested && path !== saved);
	return pick(choices);
}

// A random two-word display name, such as "Brave Otter".
export function randomName(): string {
	return [pick(ADJECTIVES), pick(NOUNS)].map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");
}

// A random room name, such as "brave-otter".
export function randomRoom(): string {
	return `${pick(ADJECTIVES)}-${pick(NOUNS)}`;
}

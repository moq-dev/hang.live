import { AVATARS } from "../random";

// Whether an avatar URL may be loaded: only one this build bundles. Another host would learn every viewer's IP, and
// earlier builds bundled more avatars, which would no longer load.
export function avatar(url: string): boolean {
	return AVATARS.includes(url);
}

// A peer's avatar URL when this build may load it, otherwise undefined.
export function peerAvatar(url: string | undefined): string | undefined {
	return url && avatar(url) ? url : undefined;
}

// A hex color, a named color, or a color function whose arguments hold no nested function. Anything else,
// such as `url(...)` or `var(--missing, url(...))`, could make a `fill` or background fetch a resource.
const SAFE_COLOR = /^\s*(?:#[0-9a-f]{3,8}|[a-z]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\))\s*$/i;

// A peer's color when it can't load anything, otherwise undefined. The browser still ignores one it can't parse.
export function peerColor(color: string | undefined): string | undefined {
	return color && SAFE_COLOR.test(color) ? color : undefined;
}

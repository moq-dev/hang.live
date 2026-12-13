// Whether an avatar URL may be loaded: only from the app itself, which bundles the defaults. Any other host
// would learn every viewer's IP.
export function avatar(url: string, app: string): boolean {
	try {
		// Relative paths resolve against the app, as an <img> would.
		return new URL(url, app).origin === new URL(app).origin;
	} catch {
		return false;
	}
}

// A peer's avatar URL when this build may load it, otherwise undefined.
export function peerAvatar(url: string | undefined): string | undefined {
	return url && avatar(url, location.href) ? url : undefined;
}

// A hex color, a named color, or a color function whose arguments hold no nested function. Anything else,
// such as `url(...)` or `var(--missing, url(...))`, could make a `fill` or background fetch a resource.
const SAFE_COLOR = /^\s*(?:#[0-9a-f]{3,8}|[a-z]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\))\s*$/i;

// A peer's color when it can't load anything, otherwise undefined. The browser still ignores one it can't parse.
export function peerColor(color: string | undefined): string | undefined {
	return color && SAFE_COLOR.test(color) ? color : undefined;
}

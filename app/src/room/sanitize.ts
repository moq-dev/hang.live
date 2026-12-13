// Whether a peer's avatar URL may be loaded: only from the app itself (the bundled defaults) or the public
// bucket the API copies uploads and provider avatars into. Any other host would learn every viewer's IP.
export function avatar(url: string, origins: { app: string; public: string }): boolean {
	let parsed: URL;
	try {
		// Relative paths resolve against the app, as an <img> would.
		parsed = new URL(url, origins.app);
	} catch {
		return false;
	}
	if (parsed.origin === new URL(origins.app).origin) return true;
	// Compare the normalized URL against the bucket path, so `public.example.com.evil.com` and `..` don't slip by.
	const bucket = origins.public.replace(/\/+$/, "");
	return parsed.href.startsWith(`${bucket}/avatar/`);
}

// A peer's avatar URL when this build may load it, otherwise undefined.
export function peerAvatar(url: string | undefined): string | undefined {
	return url && avatar(url, { app: location.href, public: import.meta.env.VITE_PUBLIC_URL }) ? url : undefined;
}

// A hex color, a named color, or a color function whose arguments hold no nested function. Anything else,
// such as `url(...)` or `var(--missing, url(...))`, could make a `fill` or background fetch a resource.
const SAFE_COLOR = /^\s*(?:#[0-9a-f]{3,8}|[a-z]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\))\s*$/i;

// A peer's color when it can't load anything, otherwise undefined. The browser still ignores one it can't parse.
export function peerColor(color: string | undefined): string | undefined {
	return color && SAFE_COLOR.test(color) ? color : undefined;
}

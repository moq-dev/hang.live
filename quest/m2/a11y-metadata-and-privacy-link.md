# [S] Fix keyboard/screen-reader accessibility, dark CSS, Twitter/mobile metadata, and /privacy link

## Goal

Fix keyboard and screen-reader accessibility gaps, dark-only CSS and reduced-motion rules, Twitter/mobile `<head>` metadata, and `/privacy` discoverability and contrast without introducing bespoke UI wrappers or extra mobile toolbar chrome.

## Plan

Settled decisions (from `#271` triage):
- ✅ Split the blocked-`localStorage` module-load `SecurityError` crash out into a standalone `[XS]` fix PR (`fix/safe-localstorage`) so it lands immediately without colliding with open PRs `#267`/`#268`, keeping the remaining `#271` work in this `[S]` quest.
- ✅ Drop touch-only master volume chrome for `Volume` (`app/src/controls.tsx:545-599`): phones and tablets have hardware volume buttons and PR `#269` adds per-peer remote tile volume, so adding extra mobile toolbar chrome for 100–200% master boost is unnecessary complexity (rejected: adding touch volume UI to `controls.tsx`).
- ✅ Switch `twitter:card` to `summary` using the existing `/image/icon-default-128px.png` rather than adding a new binary OG image asset.

Implementation guidance:
- **Accessibility**:
  - **Incoming peer chat bubbles (`app/src/room/chat.ts:25-33, 76`)**: Add `aria-live="polite"` and `aria-atomic="true"` to the chat bubble root for remote tiles (`this.broadcast.source.role === "watch"`), and include the sender's name in the announced content (e.g., via a visually hidden prefix using `this.broadcast.source.user.name` / fallback name) so screen-reader users know who sent each message. `Broadcast` mounts `Chat` for local tiles too (`app/src/room/broadcast.ts:104`), so gating on remote tiles avoids double-announcing local chat.
  - **Popover keyboard handling (`app/src/controls.tsx`)**: In `Device` (`app/src/controls.tsx:277-340`, used by `Camera` and `Microphone`) and `Advanced` (`app/src/controls.tsx:651-691`), stop `keydown` propagation and close on `Escape` (matching `StreamButton` in `app/src/components/stream.tsx:110-113`). Ensure `Escape` also closes the popover when focus is still on its trigger button (or move focus into the popover on open, matching `StreamButton`), and return focus to the trigger button on `Escape`. This prevents stray character keys pressed while a popover control is focused from bubbling to `Chat`'s window `keydown` listener (`app/src/controls.tsx:482-505`) and stealing focus into room chat.
  - **Focus visibility (`app/src/controls.tsx:538, 588`, `app/src/components/create.tsx:49-71`)**: Restore visible `focus-visible` / `focus-within` rings on the room `Chat` input (`app/src/controls.tsx:538`, currently `outline-none`), the output `Volume` range slider (`app/src/controls.tsx:588`, currently `outline-none`), and the landing `Create` room input/wrapper (`app/src/components/create.tsx:49-71`, currently `focus:outline-none` on the `<input>` without a `focus-within` ring on its border container).
  - **Icon-only links (`app/src/layout/web.tsx:18-44`, `app/src/layout/app.tsx:57-63`)**: Add explicit `aria-label` attributes to the Discord, GitHub, and Email links in `app/src/layout/web.tsx` (replacing reliance on `title="Who uses Email?"` for screen readers) and to the Leave link in `app/src/layout/app.tsx` (matching Copy link's `aria-label="Copy room link"` at `app/src/layout/app.tsx:67`).
- **CSS (`app/index.css`)**:
  - Change `color-scheme: dark light;` (`app/index.css:15`) to `color-scheme: dark;` since the UI background is hardcoded `#000` (`app/index.css:17`), preventing light-mode native `<select>` popups (such as `StreamButton`'s broadcast picker in `app/src/components/stream.tsx:266-278`) and light scrollbars on light OS themes.
  - Wrap `.animate-throb` (`app/index.css:101-103`) in `@media (prefers-reduced-motion: no-preference)` (or disable it under `@media (prefers-reduced-motion: reduce)`).
- **Social/mobile metadata & `/privacy`**:
  - `app/index.html:20-26`: Change `property="twitter:*"` to `name="twitter:*"`, switch `twitter:card` from `summary_large_image` to `summary` using the existing `https://hang.live/image/icon-default-128px.png`, and add `<meta name="theme-color" content="#000000" />` and `<link rel="apple-touch-icon" href="/image/icon-default-128px.png" />`.
  - `/privacy`: Add a subtle link to `/privacy` from the landing footer (`app/src/layout/web.tsx:18-44`) and/or `app/src/about.tsx:42-70`, and brighten `"Last Updated"` in `app/src/privacy.tsx:9` from `text-gray-600` to `text-gray-400` (or lighter) to meet WCAG AA contrast on `#000`.
- **Overlap note**: Open PRs `#267` and `#268` touch `app/src/controls.tsx`, `app/index.html`, `app/index.css`, and `app/src/layout/app.tsx`; check current `main` when starting.
- **Verification**: Add tests for popover `Escape` / chat-focus isolation, remote chat `aria-live`, and icon-link accessible names, and run `just ci`.

## Closes

- [#271](https://github.com/moq-dev/hang.live/issues/271)

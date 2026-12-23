Repository-specific review rules for Hang (extends Quest's shared review rules, read from the base branch).

# Checks

- **Approach first**: judge whether the change belongs here and takes the simplest route before reading its lines. Generic media, protocol, auth, and room logic belongs upstream in `moq-dev/moq`; flag a local copy of what a `@moq/*` package provides, or a workaround for its bug, and recommend the upstream fix.
- **Boundaries**: the app reaches its Worker only through `app/src/api.ts`; `app/src/protocol.ts` is the one module both import, so it stays free of browser and Worker APIs (Biome enforces the import and global boundaries).
- **Mixed versions**: the app and its Worker deploy as one version, but open tabs keep the old app, and `just ship` runs the new Worker behind the old page while assets spread. A request or response shape or stored setting must work with the previous app build.
- **Grants**: a relay token lets a participant publish only under its own identity and subscribe only within its room. Flag any grant that widens either.

# Tests

Flag unit tests that wait on the real clock; room logic reads time through `@moq/clock`, so install `Manual` from `@moq/clock/test`. Only the real-browser suites (`app/test/media.browser.ts` and `app/test/smoke.ts`) may use real time; flag a wait in `media.browser.ts` that media from an earlier capture or stage could satisfy.

# Not findings

- Missing tests for SolidJS markup, CSS, or WebGL shaders, which are checked on the running app.
- Behavior a `@moq/*` package owns; report it upstream instead.
- Missing a shim for an API shape no deployed app build uses.

# Development

Hang uses Bun workspaces and a SolidJS frontend (`app/`), served by a
Cloudflare Worker (`app/worker/`) that signs room tokens. Media libraries live in
the pinned `moq/` submodule. The Nix relay and JS libraries use the same MoQ
revision.

```sh
git submodule update --init --recursive
direnv allow
just install
just check
just build
```

The Nix shell supports Linux and Apple Silicon macOS, matching MoQ.

`just check` runs Quest validation, a check for unused files, exports, types,
and dependencies (`fallow`), a check that every export in `app/src` and
`app/worker` has a comment above it, TypeScript, Biome, and Worker, app, and media tests.
TypeScript checks `app/` twice: against MoQ's source, and against the public
declarations MoQ's packages publish (`scripts/check-public-types.ts`), so using
an `@internal` or unexported MoQ symbol fails. Replace it with a public API, or
add one upstream.
`just check` and `just ci` run them as the tests in `quest.toml`, through
`quest test`, which gates each one and skips any whose inputs match a pass
recorded on this host. When a check reads a new file, add it to that test's
`paths`, or a stale pass can hide its failure; `just ci --no-cache` reruns them all.

Run `quest gate just build` for a standalone build.
`just fix` applies formatting and lint fixes. `just dev` starts the
frontend with its room-token routes, a local relay, and the auth service.
App builds also refresh the pinned decoder assets, including through `just deploy`.

# Deploys

Every merge to `main` deploys production (`hang.live`), the app and its Worker
as one version. No visitor gets a version before `just ship` has joined a room
through it from two browsers: it uploads each version without traffic and runs
the smoke on that version's own URL (`<id>-hang-live.kixelated.workers.dev`),
against the production relay. Then it moves the traffic, waits until every
answer comes from the new version (its `deploy.txt`), checks the site serves the
exact build, and smokes `hang.live` itself.

Cloudflare serves the old and new versions side by side for up to a minute after
a deploy, and a version answers a file it lacks with `index.html`. So a build
with new assets deploys as two versions: first the live page with both builds'
hashed `assets/` and the new Worker, then, once every answer comes from that
version (`scripts/spread.ts`), the new page. `just package` writes what the next
deploy reads from the live site: `release.txt` lists the assets to keep for
pages already open, and `commit.txt` names the commit whose smoke the live page is
checked with, so a change may edit the UI and `app/test/smoke.ts` together. A
live page that fails that smoke on `hang.live` too is skipped, so a fix still
ships. A page whose entry bundle or a lazy
chunk still fails to load, such as at a location that updates late, reloads once,
as a best effort (the inline script in `app/index.html`).

- A failed deploy ends by saying what visitors get: no new version, a new version
  and the `wrangler rollback` command that undoes it, or someone else's version. A
  failed join on `hang.live`, after the version passed on its own URL, points at
  the relay.
- Runs of the `Deploy` workflow take turns, and one that `main` has moved past
  skips itself. `just deploy` or `wrangler rollback` by hand can still land during
  a run. The run then stops at its next step and names the version that replaced
  its own, except in the second between its last look and its own switch, when it
  replaces theirs. Check `bun wrangler deployments status --env live` in `app/`
  and repeat your command if it lost.
- A run already queued and the next merge both deploy over a rollback. To hold one,
  first run `gh workflow disable deploy.yml`, then `gh run cancel <id>` for each run
  `gh run list --workflow deploy.yml` shows unfinished, and roll back once they
  stopped. Land the fix or revert on `main`, then run
  `gh workflow enable deploy.yml` and `gh workflow run deploy.yml`.
- `just deploy` deploys the checkout by hand. It needs `CLOUDFLARE_API_TOKEN` with
  the deploy token, and Git LFS content (`git lfs pull`).
- `just ship` uploads only versions, so apply a change to the route or
  `preview_urls` in `app/wrangler.jsonc` with
  `bun wrangler triggers deploy --env live`. A new version takes `RELAY_SECRET`
  from the last one uploaded; rotate it with
  `bun wrangler versions secret put RELAY_SECRET --env live`, then deploy. Every old
  version keeps signing at its own URL with the key it was uploaded with, so after a
  bug that grants too much, rotate the key and revoke the old one at the relay.
- Never run `wrangler deploy`, which sends visitors a version nothing checked.
- The scheduled `Production smoke` runs `main`'s smoke against `hang.live`.

# MoQ updates

Update the `moq/` gitlink and `inputs.moq.url` in `flake.nix` to the same
upstream commit. Run `nix flake lock`, update the Bun lockfile with `bun install`,
and migrate against that checkout's source and `MIGRATE.md` guides. Generic
media fixes belong upstream; pin a published upstream commit rather than
leaving local-only submodule commits.

# Quests

Run `quest guide` before changing a quest.
The plans under `quest/` are the backlog. Use `quest skill plan` to scope
work and `quest check` to validate it. Install
[`quest`](https://github.com/kixel-ai/quest) once on the host (for example,
`nix profile add github:kixel-ai/quest`); the dev shell in `flake.nix` does not
bundle the CLI so it never shadows the host install. The flake's `quest` input
follows moq's pin, so it moves with each MoQ update, and supplies `nixpkgs` and
`lib.mkFlake`, which builds the dev shell, `nix fmt`, and `nix flake check`. Run
`quest init` after upgrading when you want to refresh the skill stubs. There is
no `CLAUDE.md`: Claude Code reads `AGENTS.md` itself, and a `CLAUDE.md` would
stop it from loading `app/AGENTS.md`.

# Pull requests

Target `main`. `quest context pr` says what the title and description record.

No CI runs on pull requests into `main`, so run `just ci` (`quest.toml`'s checks
and the build) locally before pushing; the candidate merge queue (`Queue / Check`
on `quest-queue/main/candidate`) runs `just ci` before landing on `main`.

Open a draft once scope is settled. Run local checks, commit, push the explicit
branch refspec, and run `quest review --base origin/main` before marking it
ready. Fix or refute findings with evidence and review the changed head again.
Record the PR's size, the review, and any checks that could not run. Do not
rebase or force-push a published branch.

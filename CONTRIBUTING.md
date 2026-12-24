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
frontend, its Worker, a local relay, and the auth service.
App builds also refresh the pinned decoder assets, including through `just deploy`.

# Releases

`main` is the trunk and `release` is what ships. Every merge to `main` deploys
staging (`new.hang.live`), and every change to `release` deploys production
(`hang.live`), each the app and its Worker as one version. Each deploy
then waits until every answer comes from that version (its `deploy.txt`) and
checks the site serves the exact build it shipped, and `just smoke`
joins a room from two browsers. Any failure fails
the run: a failed deploy or site check prints the `wrangler rollback`
command, and a failed join, which may be the relay's, says so. A deploy to a
Worker without the `RELAY_SECRET` that `app/wrangler.jsonc` requires fails
before it changes anything. Staging signs
with the key of its own project, "hang.live staging", on moq.pro's staging
relay (`cdn.kixel.wtf`), so it needs that relay up and cannot reach production
rooms.

Cloudflare serves the old and new app versions side by side for up to a
minute after a deploy, and a version answers a file it lacks with
`index.html`. So `just ship` deploys the app twice: first the live page with
both releases' hashed `assets/` and the new Worker, then, once every answer comes from that
version (`scripts/spread.ts`), the new page. It finds the live release's
assets in the `release.txt` that `just package` writes, and keeps them beside
the new ones for pages already open. A page whose entry bundle or a lazy chunk
still fails to load, such as at a location that updates late, reloads once, as
a best effort (the inline script in `app/index.html`).

- Cut a release with `just release`, which opens a PR from `main` into
  `release`; merge it with a merge commit (`gh pr merge --merge`). `release`
  must be up to date to merge, and each release leaves a merge commit `main`
  lacks, so the recipe first opens a PR merging `release` into `main` when
  needed; land that one first with `quest merge`. It comes from
  `quest-sync/stable-to-main`, the one branch the merge queue does not squash.
  The `Release gate` check passes only when the merged tree matches a `main`
  commit whose staging deploy succeeded; a release PR opened before that
  deploy finishes passes once the deploy reruns it. `just release dry-run`
  prints what it would open.
- Open release PRs against `release`. A PR retargeted there runs no gate until
  it is closed and reopened, which also reruns `Check` against `release`.
- Land a serious fix on `main` first, then port it onto `release` as its own
  PR. Its tree never ran on staging, so the gate fails it; once `Check` passes,
  an admin merges it past the gate with `gh pr merge --merge --admin`. The
  production deploy's checks and `wrangler rollback` are its safety net.
- `just deploy staging` or `just deploy live` deploys the checkout by hand, for
  a hotfix or a rollback. It needs `CLOUDFLARE_API_TOKEN` with the deploy
  token, and Git LFS content (`git lfs pull`).
- The scheduled `Production smoke` runs the smoke from `release`, so it tests
  production with the smoke that shipped with it.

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
follows moq's pin, so it moves with each MoQ update, and only supplies `nixpkgs`
and the hosted `Check` workflow's `quest`. Run
`quest init` after upgrading when you want to refresh the skill stubs. There is
no `CLAUDE.md`: Claude Code reads `AGENTS.md` itself, and a `CLAUDE.md` would
stop it from loading `app/AGENTS.md`.

# Pull requests

Target `main`. `quest context pr` says what the title and description record.

No CI runs on pull requests into `main`, so run `just ci` (`quest.toml`'s checks
and the build) locally before pushing; the candidate merge queue (`Queue / Check`
on `quest-queue/main/candidate`) runs `just ci` before landing on `main`. Release
PRs into `release` run `Check` and `Release gate`, which the `release` ruleset
requires.

Open a draft once scope is settled. Run local checks, commit, push the explicit
branch refspec, and run `quest review --base origin/main` before marking it
ready. Fix or refute findings with evidence and review the changed head again.
Record the PR's size, the review, and any checks that could not run. Do not
rebase or force-push a published branch.

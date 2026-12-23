#!/usr/bin/env just --justfile

# Using Just: https://github.com/casey/just?tab=readme-ov-file#installation

mod app
mod dev

# List all of the available commands.
default:
  just --list

# Install workspaces and prepare decoder assets.
install:
	bun install --frozen-lockfile
	bun run --cwd app deps

# Run every check but the build, skipping those whose inputs match a pass recorded on this host (quest.toml).
check *args:
	quest test --tier pr --all {{args}}

# Run what CI runs: the checks, then the build. No CI runs on pull requests into main, so run it before pushing.
ci *args:
	quest test --tier gate --all {{args}}

# Automatically fix some issues.
fix:
	bun install
	bun run --cwd app fix

# Update npm dependencies and list any still outdated.
upgrade:
	# Update the NPM dependencies
	bun update
	bun outdated

# Build the app and its decoder assets.
build:
	bun install --frozen-lockfile
	bun run build

# Join a deployed site, such as https://hang.live, from two headless browsers and check each lists the other by name, and was served the given index.html, if any.
smoke origin page="":
	bun run --cwd app smoke "{{origin}}" "{{ if page == "" { "" } else { absolute_path(page) } }}"

# Deploy the app and its Worker to an environment, staging or live, then check the deployed site.
deploy env: (origin env) package (ship env)

# Open the PRs that release main to production, merging release back into main first if main lacks any of it. Safe to rerun; `just release dry-run` changes nothing.
release mode="":
	#!/usr/bin/env bash
	set -euo pipefail
	run=()
	case "{{mode}}" in "") ;; dry-run) run=(echo "would run:") ;; *) echo "error: usage: just release [dry-run]" >&2; exit 1 ;; esac
	export GH_REPO=moq-dev/hang.live
	# How many commits $2 has that $1 lacks.
	lacks() { gh api "repos/$GH_REPO/compare/$1...$2" --jq .ahead_by; }
	# The URL of the open PR from $1 into $2, if there is one, leaving out forks' branches of the same name.
	pr() { gh pr list --head "$1" --base "$2" --json url,isCrossRepository --jq 'map(select(.isCrossRepository | not))[0].url // empty'; }
	new=$(lacks release main)
	if [ "$new" = 0 ]; then
		echo "error: release already has all of main, so there is nothing to release" >&2
		exit 1
	fi
	if [ "$(lacks main release)" != 0 ]; then
		# The merge queue squashes every PR into main but one from this branch, and only a merge commit makes main contain release.
		sync=quest-sync/stable-to-main
		tip=$(gh api "repos/$GH_REPO/git/ref/heads/release" --jq .object.sha)
		if [ -z "$(gh api "repos/$GH_REPO/git/matching-refs/heads/$sync" --jq ".[] | select(.ref == \"refs/heads/$sync\") | .ref")" ]; then
			"${run[@]}" gh api "repos/$GH_REPO/git/refs" -f ref="refs/heads/$sync" -f sha="$tip" --silent
		elif [ "$(lacks "$sync" release)" != 0 ]; then
			# Only a fast-forward, so a conflict someone resolved on the branch is never lost.
			"${run[@]}" gh api -X PATCH "repos/$GH_REPO/git/refs/heads/$sync" -f sha="$tip" -F force=false --silent
		fi
		url=$(pr "$sync" main)
		if [ -z "$url" ]; then
			"${run[@]}" gh pr create --head "$sync" --base main --title "chore: merge release into main" \
				--body "Brings the release branch's commits back into main, which the next release needs. Land it with \`quest merge\`, which keeps this branch's merge commit."
		else
			echo "$url"
		fi
		echo "Land the PR into main first; the release PR below then updates itself."
	fi
	url=$(pr main release)
	if [ -z "$url" ]; then
		"${run[@]}" gh pr create --head main --base release --title "chore: release $(date -u +%F)" \
			--body "Deploys main to https://hang.live: https://github.com/$GH_REPO/compare/release...main"
	else
		echo "$url"
	fi
	echo "Once Check and Release gate pass, merge the release PR with a merge commit (gh pr merge --merge), which deploys production."

# Print the origin of an environment, staging or live.
[private]
origin env:
	@case "{{env}}" in staging) echo https://new.hang.live ;; live) echo https://hang.live ;; *) echo "error: deploy to staging or live, not {{env}}" >&2; exit 1 ;; esac

# Build the app, without credentials or deploying anything.
package:
	just app lfs
	just app build
	@# The next deploy reads this list from the live site to keep this release's assets beside its own.
	ls -1 app/dist/assets > app/dist/release.txt

# Deploy the packaged app and its Worker to an environment, then check the deployed site.
ship env:
	#!/usr/bin/env bash
	set -euo pipefail
	origin=$(just origin "{{env}}")
	# Without a token Wrangler falls back to an interactive login, whose default scopes include billing access.
	: "${CLOUDFLARE_API_TOKEN:?error: export the deploy CLOUDFLARE_API_TOKEN before deploying}"
	if [ ! -s app/dist/release.txt ]; then
		echo "error: app/dist has no release.txt; run just package" >&2
		exit 1
	fi
	trap 'echo "error: deploying {{env}} failed before anything changed" >&2' ERR
	# This may deploy twice, so name the version to roll back to instead of leaving it to Wrangler's default.
	previous=$(cd app && bun wrangler deployments status --env "{{env}}" --json | bun -e '
		const { versions } = JSON.parse(await Bun.stdin.text());
		if (versions?.length !== 1 || versions[0].percentage !== 100) throw new Error(`expected one version at 100%, got ${JSON.stringify(versions)}`);
		console.log(versions[0].version_id);
	')
	# While a deploy spreads, Cloudflare answers each request from the previous or the new app version, and a version
	# answers a file it lacks with index.html. So ship the live release's assets beside this build's, for the pages
	# the live site already served, and below, this build's assets beside the live page before switching the page.
	# Content-hashed names never collide, and this build wins the few that are not hashed.
	stage=false
	live=$(mktemp -d)
	trap 'rm -rf "$live"' EXIT
	curl -fsS -o "$live/index.html" "$origin/"
	curl -fsS -o "$live/release.txt" "$origin/release.txt"
	if cmp -s "$live/release.txt" "$live/index.html"; then
		echo "error: $origin/release.txt answers with the page instead of the live release's asset list, so this deploy would break pages already open; roll back to an app Worker version that serves it with: (cd app && bun wrangler rollback <version-id> --env {{env}})" >&2
		exit 1
	fi
	# Until an earlier deploy finishes spreading, the page and the list can come from different releases.
	if ! grep -qxF "$(sed -n 's/.*<script type="module"[^>]* src="\/assets\/\([^"]*\)".*/\1/p' "$live/index.html")" "$live/release.txt"; then
		echo "error: $origin serves a page whose script its release.txt does not list; deploy again once the last deploy finished spreading" >&2
		exit 1
	fi
	if grep -qvxFf "$live/release.txt" app/dist/release.txt; then stage=true; fi
	while IFS= read -r name; do
		if ! [[ "$name" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; then
			echo "error: $origin/release.txt names an invalid asset: $name" >&2
			exit 1
		fi
		[ -e "app/dist/assets/$name" ] && continue
		curl -fsS -o "$live/asset" "$origin/assets/$name"
		if cmp -s "$live/asset" "$live/index.html"; then
			echo "error: $origin/assets/$name is missing from the live site" >&2
			exit 1
		fi
		mv "$live/asset" "app/dist/assets/$name"
	done < "$live/release.txt"
	# Only this deploy's version answers with this file, even when the Worker is all that changed.
	id="$(date +%s)-$$"
	echo "$id" > app/dist/deploy.txt
	# Wrangler refuses the upload when the Worker lacks a secret wrangler.jsonc requires.
	trap 'echo "error: deploying {{env}} failed; if the output above shows it uploaded a version, roll back with: (cd app && bun wrangler rollback $previous --env {{env}})" >&2' ERR
	# Without an asset the live release lacks, the live site already serves all that the new page needs. The live
	# release.txt stays, since it lists the page's release. This already switches the Worker, which must serve the live page too.
	if [ "$stage" = true ]; then
		cp -r app/dist "$live/dist"
		cp "$live/index.html" "$live/release.txt" "$live/dist/"
		echo "$id assets" > "$live/dist/deploy.txt"
		(cd app && bun wrangler deploy --env "{{env}}" --assets "$live/dist")
		bun scripts/spread.ts "$origin/deploy.txt" "$live/dist/deploy.txt"
	fi
	(cd app && bun wrangler deploy --env "{{env}}")
	trap - ERR
	just verify "{{env}}" "$previous"

# Failures name `previous`, the version to roll back to.
# Check that an environment serves the version `just ship` last deployed from this checkout, then smoke-join it.
verify env previous="<version-id>":
	#!/usr/bin/env bash
	set -euo pipefail
	# This only prints the rollback command for the operator to run, never runs it, so the deploy token stays out of the smoke and its browsers.
	unset CLOUDFLARE_API_TOKEN
	origin=$(just origin "{{env}}")
	rollback="(cd app && bun wrangler rollback {{previous}} --env {{env}})"
	bundle=$(sed -n 's/.*<script type="module"[^>]* src="\([^"]*\)".*/\1/p' app/dist/index.html)
	if [ -z "$bundle" ]; then
		echo "error: app/dist/index.html names no module script; roll back with: $rollback" >&2
		exit 1
	fi
	# Once every answer comes from this version, only exact bytes prove its page, since the single-page fallback answers any missing path.
	if ! bun scripts/spread.ts "$origin/deploy.txt" app/dist/deploy.txt || ! curl -fsS "$origin/" | cmp - app/dist/index.html || ! curl -fsS "$origin$bundle" | cmp - "app/dist$bundle"; then
		echo "error: $origin does not serve this build; roll back with: $rollback" >&2
		exit 1
	fi
	# The site serves this build, so a failed join may be the relay's (or its trust of this env's key), not the deploy's.
	if ! just smoke "$origin" app/dist/index.html; then
		echo "error: {{env}} serves this build, but two browsers could not join a room; check the app, its Worker, and the relay before rolling back with: $rollback" >&2
		exit 1
	fi

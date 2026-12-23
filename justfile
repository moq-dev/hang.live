#!/usr/bin/env just --justfile

# Using Just: https://github.com/casey/just?tab=readme-ov-file#installation

mod api
mod app
mod dev

# List all of the available commands.
default:
  just --list

# Install workspaces and prepare decoder assets and API declarations.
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
	bun run --cwd api fix
	bun run --cwd app fix

# Upgrade any tooling
upgrade:
	# Update the NPM dependencies
	bun update
	bun outdated

# Build the packages
build:
	bun install --frozen-lockfile
	bun run build

# Join a deployed site, such as https://hang.live, from two headless browsers and check each lists the other by name, and was served the given index.html, if any.
smoke origin page="":
	bun run --cwd app smoke "{{origin}}" "{{ if page == "" { "" } else { absolute_path(page) } }}"

# Deploy the API and app to an environment, staging or live, then check the deployed site.
deploy env: (package env) (ship env)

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

# Build the app for an environment, staging or live, without credentials or deploying anything.
package env:
	@case "{{env}}" in staging|live) ;; *) echo "error: deploy to staging or live, not {{env}}" >&2; exit 1 ;; esac
	just app lfs
	just app build "{{env}}"
	@# The next deploy reads this list from the live site to keep this release's assets beside its own.
	ls -1 app/dist/assets > app/dist/release.txt

# Deploy the API and the packaged app to an environment, then check the deployed site.
ship env:
	#!/usr/bin/env bash
	set -euo pipefail
	case "{{env}}" in staging|live) ;; *) echo "error: deploy to staging or live, not {{env}}" >&2; exit 1 ;; esac
	# Without a token Wrangler falls back to an interactive login, whose default scopes include billing access.
	: "${CLOUDFLARE_API_TOKEN:?error: export the deploy CLOUDFLARE_API_TOKEN before deploying}"
	source "app/.env.{{env}}"
	# Refuse a build packaged for another environment before anything changes.
	if ! grep -rqF "$VITE_API_URL" app/dist/assets; then
		echo "error: app/dist was not packaged for {{env}}; run just package {{env}}" >&2
		exit 1
	fi
	if [ ! -s app/dist/release.txt ]; then
		echo "error: app/dist has no release.txt; run just package {{env}}" >&2
		exit 1
	fi
	api="(cd api && bun wrangler rollback --env {{env}})"
	app="(cd app && bun wrangler rollback --env {{env}})"
	trap 'echo "error: deploying {{env}} failed before any Worker changed" >&2' ERR
	# While a deploy spreads, Cloudflare answers each request from the previous or the new app version, and a version
	# answers a file it lacks with index.html. So ship the live release's assets beside this build's, for the pages
	# the live site already served, and below, this build's assets beside the live page before switching the page.
	# Content-hashed names never collide, and this build wins the few that are not hashed.
	stage=false
	live=$(mktemp -d)
	trap 'rm -rf "$live"' EXIT
	curl -fsS -o "$live/index.html" "$VITE_APP_URL/"
	curl -fsS -o "$live/release.txt" "$VITE_APP_URL/release.txt"
	if cmp -s "$live/release.txt" "$live/index.html"; then
		echo "error: $VITE_APP_URL/release.txt answers with the page instead of the live release's asset list, so this deploy would break pages already open; roll back to an app Worker version that serves it with: $app" >&2
		exit 1
	fi
	# Until an earlier deploy finishes spreading, the page and the list can come from different releases.
	if ! grep -qxF "$(sed -n 's/.*<script type="module"[^>]* src="\/assets\/\([^"]*\)".*/\1/p' "$live/index.html")" "$live/release.txt"; then
		echo "error: $VITE_APP_URL serves a page whose script its release.txt does not list; deploy again once the last deploy finished spreading" >&2
		exit 1
	fi
	if grep -qvxFf "$live/release.txt" app/dist/release.txt; then stage=true; fi
	while IFS= read -r name; do
		if ! [[ "$name" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; then
			echo "error: $VITE_APP_URL/release.txt names an invalid asset: $name" >&2
			exit 1
		fi
		[ -e "app/dist/assets/$name" ] && continue
		curl -fsS -o "$live/asset" "$VITE_APP_URL/assets/$name"
		if cmp -s "$live/asset" "$live/index.html"; then
			echo "error: $VITE_APP_URL/assets/$name is missing from the live site" >&2
			exit 1
		fi
		mv "$live/asset" "app/dist/assets/$name"
	done < "$live/release.txt"
	# A Worker's version changes only once its upload succeeds, after which only its trigger update can still fail.
	trap 'echo "error: deploying {{env}} failed; roll back the API Worker with: $api only if the output above shows it uploaded a version" >&2' ERR
	(cd api && bun wrangler deploy --env "{{env}}")
	# Without an asset the live release lacks, the live site already serves all that the new page needs. The live
	# release.txt stays, since it lists the page's release.
	if [ "$stage" = true ]; then
		trap 'echo "error: publishing the new assets to {{env}} failed, so its page is unchanged; roll back the API Worker with: $api" >&2' ERR
		cp -r app/dist "$live/dist"
		cp "$live/index.html" "$live/release.txt" "$live/dist/"
		# An earlier version may already serve some of the assets, so wait for a file only this version has.
		marker="stage-$(date +%s)-$$.txt"
		echo "$marker" > "$live/dist/$marker"
		(cd app && bun wrangler deploy --env "{{env}}" --assets "$live/dist")
		bun scripts/spread.ts "$VITE_APP_URL/$marker" "$live/dist/$marker"
	fi
	trap 'echo "error: deploying {{env}} failed; roll back the API Worker with: $api, and the app Worker with: $app only if the output above shows it uploaded a version" >&2' ERR
	(cd app && bun wrangler deploy --env "{{env}}")
	trap 'echo "error: {{env}} deployed, but reading its API Worker version failed; check it with: (cd api && bun wrangler deployments status --env {{env}}), then run just verify {{env}} <version-id>" >&2' ERR
	# Expect the API version Cloudflare now routes all traffic to, so an old healthy Worker cannot pass verify.
	api_version=$(cd api && bun wrangler deployments status --env "{{env}}" --json | bun -e '
		const { versions } = JSON.parse(await Bun.stdin.text());
		if (versions?.length !== 1 || versions[0].percentage !== 100) throw new Error(`expected one version at 100%, got ${JSON.stringify(versions)}`);
		console.log(versions[0].version_id);
	')
	trap - ERR
	just verify "{{env}}" "$api_version"

# Check that an environment serves this checkout's app build and a healthy API, then smoke-join it.
# With api_version, as `just ship` passes, wait until /health reports that API Worker version.
verify env api_version="":
	#!/usr/bin/env bash
	set -euo pipefail
	# This only prints the rollback commands for the operator to run, never runs them, so the deploy token stays out of the smoke and its browsers.
	unset CLOUDFLARE_API_TOKEN
	source "app/.env.{{env}}"
	app="(cd app && bun wrangler rollback --env {{env}})"
	api="(cd api && bun wrangler rollback --env {{env}})"
	bundle=$(sed -n 's/.*<script type="module"[^>]* src="\([^"]*\)".*/\1/p' app/dist/index.html)
	if [ -z "$bundle" ]; then
		echo "error: app/dist/index.html names no module script; roll back the app Worker with: $app" >&2
		exit 1
	fi
	# The new version's /health may take a while to answer: allow ten times the "few seconds" Cloudflare documents
	# (https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/).
	deadline=$((SECONDS + 30))
	expected="{{api_version}}"
	if [ -z "$expected" ]; then
		if ! curl -fsS -o /dev/null "$VITE_API_URL/health"; then
			echo "error: $VITE_API_URL/health failed; roll back the API Worker with: $api" >&2
			exit 1
		fi
	else
		until observed=$(curl -fsS "$VITE_API_URL/health" | bun -e 'console.log(JSON.parse(await Bun.stdin.text()).version)' 2>/dev/null) && [ "$observed" = "$expected" ]; do
			if [ "$SECONDS" -ge "$deadline" ]; then
				echo "error: the API Worker at $VITE_API_URL/health answered version ${observed:-none}, not $expected, within 30 s; roll back the API Worker with: $api" >&2
				exit 1
			fi
			sleep 0.5
		done
	fi
	# Only this build's exact bytes prove the deploy, since the single-page fallback answers any missing path.
	if ! bun scripts/spread.ts "$VITE_APP_URL/" app/dist/index.html || ! curl -fsS "$VITE_APP_URL$bundle" | cmp - "app/dist$bundle"; then
		echo "error: $VITE_APP_URL does not serve this build; roll back the app Worker with: $app" >&2
		exit 1
	fi
	# The site serves this build, so a failed join may be the relay's (or its trust of this env's key), not the deploy's.
	if ! just smoke "$VITE_APP_URL" app/dist/index.html; then
		echo "error: {{env}} serves this build, but two browsers could not join a room; check the app, the API, and the relay before rolling back" >&2
		exit 1
	fi

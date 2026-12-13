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

# Join a deployed site, such as https://hang.live, from two headless browsers and check each sees the other, and was served the given index.html, if any.
smoke origin page="":
	bun run --cwd app smoke "{{origin}}" "{{ if page == "" { "" } else { absolute_path(page) } }}"

# Deploy the API and app to an environment, staging or live, then check the deployed site.
deploy env: (package env) (ship env)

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
	# Cloudflare serves the previous and new app versions side by side while a deploy spreads, so ship the live
	# release's assets beside this build's: a page the live site served can then still load its lazy chunks and
	# workers from a machine already on this version. Content-hashed names never collide, and this build wins the
	# few that are not hashed. The single-page fallback answers a missing file with index.html, which no asset is.
	live=$(mktemp -d)
	trap 'rm -rf "$live"' EXIT
	curl -fsS -o "$live/index.html" "$VITE_APP_URL/"
	curl -fsS -o "$live/release.txt" "$VITE_APP_URL/release.txt"
	if cmp -s "$live/release.txt" "$live/index.html"; then
		echo "warning: $VITE_APP_URL publishes no release.txt yet, so this deploy keeps no previous assets" >&2
	else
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
	fi
	# A Worker's version changes only once its upload succeeds, after which only its trigger update can still fail.
	trap 'echo "error: deploying {{env}} failed; roll back the API Worker with: $api only if the output above shows it uploaded a version" >&2' ERR
	(cd api && bun wrangler deploy --env "{{env}}")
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
	# Cloudflare spreads a deployment over seconds with no signal when it is done, and meanwhile even one
	# location answers from the old and new versions side by side (https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/),
	# so wait until the edge has served each version, allowing ten times the "few seconds" Cloudflare documents.
	# The single-page fallback answers any missing path with index.html, so only this build's exact bytes prove the deploy.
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
		# A slow API must not use up the app Worker's window, or its delay would blame the app.
		deadline=$((SECONDS + 30))
	fi
	serves() {
		until curl -fsS "$VITE_APP_URL$1" | cmp -s - "app/dist$2"; do
			if [ "$SECONDS" -ge "$deadline" ]; then
				echo "error: $VITE_APP_URL$1 did not serve this build's app/dist$2 within 30 s; roll back the app Worker with: $app" >&2
				exit 1
			fi
			sleep 0.5
		done
	}
	serves / /index.html
	serves "$bundle" "$bundle"
	# The site serves this build, so a failed join may be the relay's (or its trust of this env's key), not the deploy's.
	if ! just smoke "$VITE_APP_URL" app/dist/index.html; then
		echo "error: {{env}} serves this build, but two browsers could not join a room; check the app, the API, and the relay before rolling back" >&2
		exit 1
	fi

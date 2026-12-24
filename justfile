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

# Deploy the app and its Worker to https://hang.live, then check it.
deploy: package ship

# Build the app, without credentials or deploying anything.
package:
	just app lfs
	just app build
	@# The next deploy reads these from the live site: the assets to keep beside its own, and the commit whose smoke the page passes.
	ls -1 app/dist/assets > app/dist/release.txt
	git rev-parse HEAD > app/dist/commit.txt

# No visitor gets a version before two browsers joined a room through it. Failures say whether anything changed.
# Deploy the packaged app and its Worker to https://hang.live, then check it.
ship:
	#!/usr/bin/env bash
	set -euo pipefail
	origin=https://hang.live
	export WRANGLER_HIDE_BANNER=true
	# Without a token Wrangler falls back to an interactive login, whose default scopes include billing access.
	: "${CLOUDFLARE_API_TOKEN:?error: export the deploy CLOUDFLARE_API_TOKEN before deploying}"
	if [ ! -s app/dist/release.txt ] || [ ! -s app/dist/commit.txt ]; then
		echo "error: app/dist has no release.txt or commit.txt; run just package" >&2
		exit 1
	fi
	# Print the version every visitor gets.
	live() {
		(cd app && bun wrangler deployments status --env live --json) | bun -e '
			const { versions } = JSON.parse(await Bun.stdin.text());
			if (versions?.length !== 1 || versions[0].percentage !== 100) throw new Error(`expected one version at 100%, got ${JSON.stringify(versions)}`);
			console.log(versions[0].version_id);
		'
	}
	# This may deploy twice, so name the version to roll back to instead of leaving it to Wrangler's default.
	previous=$(live)
	rollback="(cd app && bun wrangler rollback $previous --env live)"
	# The version this deploy last left live, and the one it is replacing that with.
	current=$previous
	next=$previous
	work=$(mktemp -d)
	# Every failure ends by saying what visitors get and what to do. CI's deploys take turns, but one by hand or a rollback
	# can land during another, and its version must not be rolled back or replaced by this one.
	finish() {
		local code=$? now
		rm -rf "$work"
		[ $code != 0 ] || return 0
		now=$(live) || now=$next
		if [ "$now" != "$current" ] && [ "$now" != "$next" ]; then
			echo "error: this deploy stopped because another deploy or a rollback made version $now live; it stays live until you deploy again" >&2
		elif [ "$now" = "$previous" ]; then
			echo "error: the deploy failed; no visitor has a new version" >&2
		else
			echo "error: the deploy failed; visitors may have a new version, so roll back with: $rollback" >&2
		fi
	}
	trap finish EXIT
	# While a deploy spreads, Cloudflare answers each request from the previous or the new app version, and a version
	# answers a file it lacks with index.html. So ship the live release's assets beside this build's, for the pages
	# the live site already served, and below, this build's assets beside the live page before switching the page.
	# Content-hashed names never collide, and this build wins the few that are not hashed.
	stage=false
	mkdir "$work/live"
	for file in index.html release.txt commit.txt; do
		curl -fsS -o "$work/live/$file" "$origin/${file#index.html}"
	done
	if cmp -s "$work/live/release.txt" "$work/live/index.html"; then
		echo "error: $origin/release.txt answers with the page instead of the live release's asset list, so this deploy would break pages already open; roll back to an app Worker version that serves it with: (cd app && bun wrangler rollback <version-id> --env live)" >&2
		exit 1
	fi
	# Until an earlier deploy finishes spreading, the page and the list can come from different releases.
	if ! grep -qxF "$(sed -n 's/.*<script type="module"[^>]* src="\/assets\/\([^"]*\)".*/\1/p' "$work/live/index.html")" "$work/live/release.txt"; then
		echo "error: $origin serves a page whose script its release.txt does not list; deploy again once the last deploy finished spreading" >&2
		exit 1
	fi
	# The live page answers to the smoke it shipped with, since this build's may expect UI only this build has. The site only
	# names a commit, and only one this checkout already contains runs. For any other, this build's smoke has to do.
	smoke=app/test/smoke.ts
	commit=$(cat "$work/live/commit.txt")
	if [[ "$commit" =~ ^[0-9a-f]{40}$ ]] && git merge-base --is-ancestor "$commit" HEAD; then
		git archive "$commit" app/test | tar -x -C "$work"
		smoke=$work/app/test/smoke.ts
	fi
	if grep -qvxFf "$work/live/release.txt" app/dist/release.txt; then stage=true; fi
	while IFS= read -r name; do
		if ! [[ "$name" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; then
			echo "error: $origin/release.txt names an invalid asset: $name" >&2
			exit 1
		fi
		[ -e "app/dist/assets/$name" ] && continue
		curl -fsS -o "$work/asset" "$origin/assets/$name"
		if cmp -s "$work/asset" "$work/live/index.html"; then
			echo "error: $origin/assets/$name is missing from the live site" >&2
			exit 1
		fi
		mv "$work/asset" "app/dist/assets/$name"
	done < "$work/live/release.txt"
	# Only this deploy's version answers with this file, even when the Worker is all that changed.
	id="$(date +%s)-$$"
	echo "$id" > app/dist/deploy.txt

	# Run smoke $1 on URL $2, which must serve page $3. It is not given the deploy token, and finds Playwright in the app's packages.
	join() {
		env -u CLOUDFLARE_API_TOKEN NODE_PATH="$PWD/app/node_modules" bun "$1" "$2" "$3"
	}
	# Upload site directory $2 as version $1, which gets no traffic, and wait for its own URL.
	upload() {
		local name=$1 dist=$2
		(cd app && WRANGLER_OUTPUT_FILE_PATH="$work/$name.json" bun wrangler versions upload --env live --assets "$dist" --message "$name of $(git rev-parse --short HEAD)")
		bun -e '
			const lines = (await Bun.file(process.argv[1]).text()).trim().split("\n").map((line) => JSON.parse(line));
			const { version_id, preview_url } = lines.find(({ type }) => type === "version-upload");
			if (!preview_url) throw new Error("the version has no URL to check; turn them on with: (cd app && bun wrangler triggers deploy --env live)");
			await Bun.write(process.argv[2], version_id);
			await Bun.write(process.argv[3], preview_url);
		' "$work/$name.json" "$work/$name.id" "$work/$name.url"
		bun scripts/spread.ts "$(cat "$work/$name.url")/deploy.txt" "$dist/deploy.txt"
	}
	# Send every visitor to version $1, and wait until all of them get it, unless someone else's version replaces it.
	serve() {
		[ "$(live)" = "$current" ]
		next=$(cat "$work/$1.id")
		(cd app && bun wrangler versions deploy "$next@100" --env live --yes)
		current=$next
		for _ in {1..10}; do
			if bun scripts/spread.ts "$origin/deploy.txt" "$2/deploy.txt" 30; then return; fi
			[ "$(live)" = "$current" ]
		done
		return 1
	}

	# Without an asset the live release lacks, the live site already serves all that the new page needs. The live
	# release.txt and commit.txt stay, since they describe the page's release. This already switches the Worker, which must
	# serve the live page too.
	if [ "$stage" = true ]; then
		cp -r app/dist "$work/assets"
		cp "$work/live/"* "$work/assets/"
		echo "$id assets" > "$work/assets/deploy.txt"
		upload assets "$work/assets"
		if ! join "$smoke" "$(cat "$work/assets.url")" "$work/live/index.html"; then
			if join "$smoke" "$origin" "$work/live/index.html"; then
				echo "error: the live page works on $origin but not with this build's Worker and assets" >&2
				exit 1
			fi
			# A live page that is already broken, such as by a relay update, must not hold back its fix.
			echo "The live page fails on $origin too, so skip it and switch straight to the new page, which may take a reload to load until it spread." >&2
			stage=false
		fi
	fi
	upload page "$PWD/app/dist"
	join app/test/smoke.ts "$(cat "$work/page.url")" "$PWD/app/dist/index.html"

	if [ "$stage" = true ]; then serve assets "$work/assets"; fi
	serve page "$PWD/app/dist"

	# Every answer comes from this version, so only exact bytes prove its page, since the single-page fallback answers any missing path.
	bundle=$(sed -n 's/.*<script type="module"[^>]* src="\([^"]*\)".*/\1/p' app/dist/index.html)
	if [ -z "$bundle" ] || ! curl -fsS "$origin/" | cmp - app/dist/index.html || ! curl -fsS "$origin$bundle" | cmp - "app/dist$bundle"; then
		echo "error: $origin does not serve this build" >&2
		exit 1
	fi
	# This version passed the smoke on its own URL, so a failed join here may be the relay's, not the deploy's.
	if ! join app/test/smoke.ts "$origin" "$PWD/app/dist/index.html"; then
		echo "error: $origin serves this build, but two browsers could not join a room; check the relay before rolling back" >&2
		exit 1
	fi
	[ "$(live)" = "$current" ]
	echo "Deployed. To undo it: $rollback"

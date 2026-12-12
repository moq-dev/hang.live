{
  description = "hang.live development environment";

  nixConfig = {
    extra-substituters = [
      "https://nix.moq.dev"
      "https://nix.kixel.quest"
    ];
    extra-trusted-public-keys = [
      "nix.moq.dev-1:BZ0DtCypDFv1ESX3hxuB42yc0vitSA1YHojSmVwB5bk="
      "nix.kixel.quest-2:VxG5pPqlpBKsAoH+pudaBvTehL5DRBbkMtblKZnK8qY="
    ];
    fallback = true;
  };

  inputs = {
    moq.url = "github:moq-dev/moq/28d8eb84d640c2db6b516e1a1115c34400975787";
    # quest's nixpkgs, so every repository's dev shell gets the same C compiler and mbx
    # shares build scripts, proc-macros, and the crates built on them across repositories.
    nixpkgs.follows = "quest/nixpkgs";
    flake-utils.follows = "moq/flake-utils";
    # Quest's CLI, which serves the guide and the skills its stubs call.
    # Untagged, so flake.lock alone pins it: `nix flake update quest`, then rerun `quest init`.
    quest = {
      url = "github:kixel-ai/quest";
      inputs.flake-utils.follows = "flake-utils";
      # Its own nixpkgs pin only supplies Bun, which ours already matches; following
      # ours skips fetching a second nixpkgs on every cold shell (~15s).
      inputs.nixpkgs-bun.follows = "nixpkgs";
    };
  };

  outputs =
    {
      nixpkgs,
      flake-utils,
      moq,
      quest,
      ...
    }:
    flake-utils.lib.eachSystem [ "x86_64-linux" "aarch64-linux" "aarch64-darwin" ] (
      system:
      let
        pkgs = import nixpkgs { inherit system; };
        # The browser tests launch only full Chromium.
        PLAYWRIGHT_BROWSERS_PATH = "${
          pkgs.playwright-driver.browsers.override {
            withFirefox = false;
            withWebkit = false;
            withChromiumHeadlessShell = false;
          }
        }";
      in
      {
        devShells.default = pkgs.mkShell {
          inherit PLAYWRIGHT_BROWSERS_PATH;
          # Names the checkout's root, the nearest directory up holding flake.nix, so `quest test` runs
          # its tasks here instead of entering the shell again, whose nested TMPDIR gives Chromium a
          # socket path too long to bind.
          shellHook = ''
            QUEST_DEV_SHELL=$PWD
            while [ ! -f "$QUEST_DEV_SHELL/flake.nix" ] && [ "$QUEST_DEV_SHELL" != / ]; do
              QUEST_DEV_SHELL=$(dirname "$QUEST_DEV_SHELL")
            done
            if [ -f "$QUEST_DEV_SHELL/flake.nix" ]; then
              export QUEST_DEV_SHELL
            else
              unset QUEST_DEV_SHELL
            fi
          '';
          nativeBuildInputs = with pkgs; [
            bun
            # Wrangler's local dev server refuses to run under Bun, whose fetch()
            # ignores Miniflare's dispatcher; `bun wrangler` picks Node from PATH.
            nodejs_24
            just
            rsync
            # mkShell points DEVELOPER_DIR at Nix's Apple SDK, which breaks macOS's
            # /usr/bin/git shim (it asks xcrun for git and finds none).
            git
            git-lfs
            quest.packages.${system}.default
            moq.packages.${system}.moq-relay
            moq.packages.${system}.moq
          ];
        };
        # Only what `just smoke` needs, so the hourly smoke skips fetching the relay and CLIs.
        devShells.smoke = pkgs.mkShell {
          inherit PLAYWRIGHT_BROWSERS_PATH;
          nativeBuildInputs = with pkgs; [
            bun
            just
          ];
        };
      }
    );
}

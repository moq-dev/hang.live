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
    moq.url = "github:moq-dev/moq/d2118f7454548c1ff1e82cac735868a5e575d8d6";
    # quest's nixpkgs, so every repository's dev shell gets the same C compiler and mbx
    # shares build scripts, proc-macros, and the crates built on them across repositories.
    nixpkgs.follows = "quest/nixpkgs";
    # moq's own pin, which the relay and decoder are built with, so a cold shell fetches one
    # nixpkgs instead of two. Supplies `lib.mkFlake` below and the nixpkgs pin above.
    quest.follows = "moq/quest";
  };

  outputs =
    {
      self,
      nixpkgs,
      quest,
      moq,
      ...
    }:
    quest.lib.mkFlake {
      inherit self nixpkgs;
      # The TypeScript preset adds its own tsc and Biome, whose versions differ from package.json's.
      ts = false;
      # Later quest pins pass more arguments, so keep the `...`.
      perSystem =
        {
          pkgs,
          system,
          ...
        }:
        let
          # The browser tests launch only full Chromium.
          PLAYWRIGHT_BROWSERS_PATH = "${pkgs.playwright-driver.browsers.override {
            withFirefox = false;
            withWebkit = false;
            withChromiumHeadlessShell = false;
          }}";
        in
        {
          shell = {
            inherit PLAYWRIGHT_BROWSERS_PATH;
            packages = with pkgs; [
              bun
              # Wrangler's local dev server refuses to run under Bun, whose fetch()
              # ignores Miniflare's dispatcher; `bun wrangler` picks Node from PATH.
              nodejs_24
              # moq's libav build, run by `just install`, takes its file lock through python3.
              python3
              git-lfs
              moq.packages.${system}.moq-relay
              moq.packages.${system}.moq
            ];
          };
          # Only what `just smoke` needs, so the scheduled smoke skips fetching the relay and CLIs.
          devShells.smoke = pkgs.mkShell {
            inherit PLAYWRIGHT_BROWSERS_PATH;
            nativeBuildInputs = with pkgs; [
              bun
              just
            ];
          };
        };
    };
}

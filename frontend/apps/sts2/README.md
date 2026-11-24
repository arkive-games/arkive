# Slay the Spire 2 compendium

The app opens the card library at `/cards`. It reads the generated dataset and
portraits from separate artifact hosts in production; configure
`VITE_DATA_BASE_URL` and `VITE_RESOURCE_BASE_URL` at build time.

## Refresh and preview

1. Update the installed game to the current public Steam build and check its
   `release_info.json`. Use the same installation for both extraction steps.
2. Point the gdex STS2 profile at that installation and a fresh export directory.
   Use a gdex build with the `CharacterModel` and `CardPoolModel` property
   allowlists. Run `gdex export --profile sts2 --only images localization` and
   `gdex models --profile sts2` against the same profile.
3. From the worktree root, run the .NET 10 card preview extractor against the
   same installation and export:
   `dotnet run --project tools/apps/sts2/card_preview/CardPreview.csproj --artifacts-path .local/sts2/card-preview-build -- "<game installation>" "<gdex export>"`.
   It runs the game's upgrade logic on fresh card models outside of combat
   and exports Timeline card rewards and their score thresholds.
4. From `tools/`, set `STS2_RAW` to the resulting export and
   `STS2_DATA_OUT` / `STS2_RES_OUT` to fresh directories. Run
   `uv run --locked python -m sts2.encyclopedia` and check that the new
   `version.json` agrees with the installed build. Run
   `uv run --locked pytest apps/sts2/tests` with the same raw export.
5. From `frontend/`, run `pnpm dev:sts2` and open
   `http://localhost:15175`. Dev prefers a complete refresh in
   `.local/sts2/data` and `.local/sts2/resource` at the worktree root.
   Set `STS2_DATA_DIR` and `STS2_RES_DIR` to override both locations; without
   either a refresh or overrides, dev uses the sibling artifact directories.

The November 2026 refresh was verified against public build `v0.111.1`
(Steam build `26655341`). Raw exports and artifact files are not committed to
the monorepo. Card previews show the first upgrade without combat modifiers.

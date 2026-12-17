# Moving Arkive exports to another Windows PC

A Git checkout restores the programs. To reproduce a particular release, keep the
matching raw export, game build identifier, mappings, private profiles and reference
tables together. A later launcher update may replace the source files. Save the
original artifacts as a comparison target, especially for hand-calibrated maps.

## Setup

1. Install Git, Python 3.13 through uv and the .NET 10 SDK. Grant access to the
   private artifact repositories and arkive-games/uex-profiles. Clone the
   arkive-games/arkive, uex, gdex, unex and laex repositories side by side.
   After checking out a specific exporter revision, run
   `git submodule sync --recursive` and `git submodule update --init --recursive`
   there. Build each exporter with `dotnet build`. Run the tests where present.
2. Recreate local profiles from each tool's example. For Uex use the private
   profiles directory and edit each game's local.json. Set UEX_PROFILES to the
   directory, then run `uex doctor --profile <name>`. Check both the game path
   and output path. Keep keys and per-build overrides outside source control.
3. In arkive/tools run `uv sync --locked`. Start from .env.example, point
   inputs at the restored directories, and use fresh data and resource output
   directories. Set `$env:PYTHONPATH = "apps;packages"` in PowerShell.
   In the table, run Python modules with `uv run --locked python -m` from tools.
   Keep different builds separate. Do not copy virtual environments.
4. After generation compare counts, locales, version files, sampled images and
   checksums against the saved release. Recheck calibration if the map changed.
   A successful process exit alone cannot detect missing textures or stale tables.

## Inputs and rebuild entry points

| Game | Restore first | Rebuild |
| --- | --- | --- |
| AION2 | RAW_DATA_PATH points at Content. Keep each season separate. | aion2.tools.maps.extract, then aion2.tools.maps.emit_frontend. See tools/README.md for art. |
| Palworld | Matching Uex profile and mapping. PALWORLD_RAW ends in Pal/Content/Pal. | palworld.maps extract, emit and tiles. Recalibrate only when needed. Use palworld.encyclopedia for the catalog. |
| Slay the Spire 2 | Gdex images, localization, models, release_info.json and the matching installed game for previews. | Follow frontend/apps/sts2/README.md on the compendium revision. Run sts2.encyclopedia after previews. |
| V Rising | Unex export, client and server EntityScenes, installed localization, and the four reference JSONs in .env.example. | Run vrising.maps extract and regions, then vrising.markers extract and vrising.knowledge extract before vrising.maps emit and tiles. Keep the reviewed calibration. |
| Lost Ark | SQLite TableData, IconInfo.loa, MapData, icon atlases and map images. Use Laex for package artwork. | lostark emit and lostark maps with the required map identifiers. See apps/lostark/NOTES.md. |
| Lord of Mysteries | Keep the patched C7 export and its build marker together. Save Manifest_UFSFiles_Win64.txt if the launcher lacks it. | See apps/gmzz/README.md. When restoring the fallback, put the file in GMZZ_PATCHED/C7/Content. Keep GMZZ_KSBC_MASK in the private environment for packed tables. For build 2423112 use the season two revision (#289) with gmzz.fellows --reuse-assets and the matching resource-gmzz artwork. |
| Ragnarok Online 3 | Preserve RO3_STAGE, its catalog, game config inputs and the Unex export. | Follow apps/ro3/NOTES.md in order. Check that catalog paths still resolve after moving. |
| Phantom Blade Zero | Matching Uex profile and the ProjectPBZ tree. Preserve the derived placement and flow files. | See apps/pbz/maps/__main__.py for input roots. Run pbz.maps all and pbz.wiki all. |
| Silver Palace | Matching Uex profile, mappings, base and patch tables, puzzle JSON and map textures. | Follow apps/silverpalace/README.md. The generated city map cannot replace the input tables. |
| Order of the Sinking Star | Original contributor data and unoptimized tiles. Save both private artifact repositories. | Follow apps/oss/README.md. Never use an already optimized map as the original input. |
| ArcheAge Chronicles | X5/Content with the same build's tables, locale files and textures. | See apps/archeage/README.md on the ArcheAge revision. Run archeage with --raw, --data, --resources, --build and optionally --art. |

For unmerged work fetch the exact review head, for example
`git fetch origin refs/pull/290/head` followed by
`git worktree add --detach ../arkive-sts2 FETCH_HEAD`. Keep a separate tools
environment per revision. The December 2026 recovery revisions are Arkive
#290 (STS2), #291 (ArcheAge), #292 (Lost Ark), #294 (GMZZ), gdex #1,
uex #5, unex #1, and tc-imba/ue5-unpacker #1. Use the pinned submodule from
Uex. The unpacker README lists the Rust tool revisions. Existing exports can
be processed without installing the unpacker.

# ArcheAge Chronicles pipeline

Consumes a uex/FModel-compatible export of X5/Content and emits separate data and
WebP resource artifacts. No game archives, keys, mappings or machine profiles are
stored in this repository.

## Extract

Use GAME_ArcheAgeChronicles rather than a generic UE version. The enum selects
custom archive handling; it does not include an AES key. Supply the client's key
and its matching usmap through your local uex profile.

The tested extractor used CUE4Parse upstream revision
18d2b8bce789143dbd30fe67c35e28c394ff05f4, verified on November 9, 2026.
Two archives mounted and 126,445 files were indexed. Three Blueprint parse probes
passed, and the adapted uex suite passed 61 tests. That uex worktree is separate
from the Arkive source tree and preserves the original extractor checkout.

Export these roots under X5/Content:

- Design/CMS
- Design/ResourceTable
- Localization/String
- UI/Graphic/Texture
- Data/BuiltData/Maps/ArcheWorld

## Emit

With tools/apps on PYTHONPATH, invoke the tools Python environment:

    python -m archeage --raw <export-root> --data <data-archeage> --resources <resource-archeage> --build <client-build> --art

The raw root contains X5/Content. Omit --art for a data-only refresh. Use
--art --skip-maps to refresh icons without rebuilding terrain tiles. Pillow is
needed only for image conversion.

Outputs include manifest.json, wiki/<table>.json, locales/<locale>/<table>.json,
map/<group>.json, and locations/<table>/<id>.json. Resources keep game-relative
UI paths with WebP extensions, plus tiles/archeworld/<level>/<x>_<y>.webp.
There are 284 CMS tables in the tested export. Named IDs retain their source
values. Sequence tables use compound IDs; draw boxes, voucher groups, loot
groups and item-option groups retain every member under a shared natural ID.
Other duplicate IDs receive stable row suffixes rather than dropping rows.
Quest text keys include the character class, and sequence text keys include
their ordering columns.

## Coordinates and images

OriginMap.csv supplies the world bounds and the 5,100-unit gathering sector
width. Gathering point positions are stored relative to their one-based sector
index; add `(sectorIndex - 1) * sectorWidth` to X and Y. Z is already absolute.
Other exported world point types are absolute and must not receive this offset.

The authored map uses X toward image X and Y toward image Y, without flips.
A sampled gathering/land-mask check preferred this orientation (97.94% on land)
over all seven alternatives. Bounds are X [-918000, 918000] and
Y [-1173000, 1275000]. No centering offset is fitted by eye.

Each WorldmapVT capture stores a 12,288-square authored image in the top-left of
a 16,384-square texture. Crop storage padding, reduce each capture independently,
then stitch the 3x4 grid into 6144x8192. The pipeline emits 512-square tiles at
levels 0 through 4. Edge padding uses the ocean color rather than black.

## Languages and limits

The six translated client cultures are en, ja, ko, pt-BR, zh-CN and zh-TW.
CMS locales de/fr/es-ES/ru repeat Korean text except for one string each and have
no translated locres in this build. English fallback applies to untranslated
Korean placeholders outside ko-KR; genuine translations retain priority.

Names explicitly marked as test content are hidden in ordinary catalogs.
Internal records remain accessible in the full database. Weighted NPC rosters are retained on each spawn point, with catalog locations
indexed for every candidate. The map uses the first public candidate as its
representative and links the full roster in its popup. Markers deduplicate
by source GUID across exported phases; dungeon-named layers are excluded from
the overworld. Static data cannot establish quest conditions or runtime spawn
probabilities. These limits must not be presented as a complete live-world census.

Run the focused fixtures with:

    python -m pytest tools/apps/archeage/test_emit.py -q

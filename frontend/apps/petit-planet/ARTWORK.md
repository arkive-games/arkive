# Petit Planet guide artwork

The site owner selected in-game artwork to identify items in this guide.
These are third-party downloads, not captures made by Arkive. This display
decision is not a publisher license and is not a grant to redistribute an art
pack. No official endorsement is claimed.

Neighbor, ingredient and other recipe source pages are recorded in
`src/artwork.ts` (including the 5 planet crew portraits `local3.png` Glenn,
`local5.png` Elsasani, `local7.png` Mors, `local16.png` Trixie and
`local1007.png` Mobai downloaded from `https://petitplanet.wiki/` and
cross-checked against `https://xbgd.pid.im/neighbors/{id}/`; wiki text is
CC BY-NC-SA 4.0 while in-game character icons are tagged Fair Use on the wiki
and belong to the game's rights holder with no separate publisher license). All
317 Omnidex creature icons (269 main + 48 Season of Snowfall) are stored locally
under `public/assets/creatures/` as standalone PNGs archived from the upstream
`planet_wiki` (`xbgd.pid.im` / `mumu-petitplanet.com`) release dataset, with each
creature's originating detail URL kept in `src/creature-records.json`. The header
uses the game's app icon as shown in
its [App Store listing](https://apps.apple.com/cn/app/id6776623426), not an
Apple badge. All displayed images are served by the guide itself.

The portal directory reuses this app icon. Its separate catalog cover,
`apps/meta/src/assets/petit-planet-catalog.jpg`, is the first promotional
image (KV-1) from the same [publisher-supplied store listing](https://apps.apple.com/cn/app/id6776623426).

The portal carousel is separate: the two `petit-planet-poster*.webp` crops
are from an AI-assisted Arkive promotional illustration, not official key art
or a game screenshot. The owner supplied a winter garden illustration as
an image reference. Its neighbors appear in a newly composed reading scene.
The reference does not constitute a publisher license or endorsement.

The [44 additional icon matches](RECIPE-ICON-SOURCES.md) record the exact
source images, per-dish detail references and hashes for the expanded catalog.

## Crop, growth-stage and plant icons

The 128-pixel icons under `public/assets/crops/` (85 harvested fruits, 17 seed
jars, 33 seedling stages and 85 variant-specific mature plants) and
`public/assets/plants/` (20 environmental plants plus Shiitake `50130.png`,
Enoki `50131.png`, Wildgrass `50000.png` and Oyster Mushroom `50132.png`) were
downloaded locally from `https://petitplanet.wiki/` and
`https://xbgd.pid.im/gathering/` (wiki text under CC BY-NC-SA 4.0; in-game
artwork belongs to its respective rights holder, with no publisher license or
endorsement claimed). Wildgrass (`50000.png`) was cross-verified identical
between `https://petitplanet.wiki/Wildgrass` (`File:Wildgrass_Icon.png`) and
`https://xbgd.pid.im/gathering/#gather-50000` (`15025.png`); Oyster Mushroom
(`50132.png`) comes directly from `https://xbgd.pid.im/gathering/#gather-50132`
(`51148.png`) and is distinct from `King Oyster Mushroom` (`50138`). Each plant
record in `src/plant-specimens.json` retains its originating `source` page URL.

## Six recipe icons

The published file is the downloaded 128-pixel PNG, not a screenshot of the
source website. The recipe page displays the same dish at 256 pixels. Both
images were compared for each row: the same subjects, dishes and garnishes
are present, with no visible watermark, caption, site logo or third-party UI.

| Local file under `public/assets/recipes/` | Recipe record | Downloaded PNG | Recipe page illustration |
| --- | --- | --- | --- |
| porkEgg.png | [2110091](https://xbgd.pid.im/cooking/2110091/) | [91009](https://xbgd.pid.im/assets/standalone/91009.png) | [729](https://xbgd.pid.im/assets/standalone/729.png) |
| vegMash.png | [2110093](https://xbgd.pid.im/cooking/2110093/) | [31422](https://xbgd.pid.im/assets/standalone/31422.png) | [94454](https://xbgd.pid.im/assets/standalone/94454.png) |
| pineappleRice.png | [2110074](https://xbgd.pid.im/cooking/2110074/) | [48354](https://xbgd.pid.im/assets/standalone/48354.png) | [57044](https://xbgd.pid.im/assets/standalone/57044.png) |
| floralMilk.png | [2110112](https://xbgd.pid.im/cooking/2110112/) | [17222](https://xbgd.pid.im/assets/standalone/17222.png) | [38006](https://xbgd.pid.im/assets/standalone/38006.png) |
| pineappleJuice.png | [2110114](https://xbgd.pid.im/cooking/2110114/) | [2326](https://xbgd.pid.im/assets/standalone/2326.png) | [64506](https://xbgd.pid.im/assets/standalone/64506.png) |
| fruitSeafood.png | [2110096](https://xbgd.pid.im/cooking/2110096/) | [56649](https://xbgd.pid.im/assets/standalone/56649.png) | [70833](https://xbgd.pid.im/assets/standalone/70833.png) |

The potato slot in 2110093 and pineapple slot in 2110074 require purple
ingredients. That is distinct from the blue **finished dish** quality on
2110091, 2110096, 2110112 and 2110114.

## Sidebar and navigation icons

The encyclopedia sidebar (`src/Shell.tsx`) reuses existing verified local assets
from `public/assets/` rather than introducing new or fabricated icons:

- `neighbors`: `public/assets/neighbors/yunguo.png` (Yunguo portrait)
- `recipes`: `public/assets/recipes/carrotStew.png` (Carrot Stew dish icon)
- `plants`: `public/assets/crops/30220-plant.png` (Mature Tomato plant icon)
- `plants/crop`: `public/assets/crops/30220.png` (Tomato fruit icon)
- `plants/flowers`: `public/assets/flowers/flower-50202.webp` (Yellow Daisy icon)
- `plants/scenery`: `public/assets/plants/50134.png` (Ginkgo Tree icon)
- `plants/forage`: `public/assets/plants/50130.png` (Shiitake Mushroom icon)
- `creatures`: `public/assets/creatures/creature-land-44054.png` (Common Tiger Butterfly icon)
- `creatures/water`: `public/assets/creatures/creature-water-41001.png` (Calico Koi icon)
- `creatures/land`: `public/assets/creatures/creature-land-44052.png` (Kabuto Beetle icon)
- `creatures/coast`: `public/assets/creatures/creature-coast-43007.png` (Hermit Crab icon)

All eleven files inherit the exact upstream sources and rights boundaries
documented above (third-party downloads for item identification only; game
artwork remains owned by the respective rights holder, with no publisher license
or official endorsement claimed).

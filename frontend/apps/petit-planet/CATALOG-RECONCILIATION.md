# December 11 handbook reconciliation

The owner's in-game counters are 202 plants, 317 creatures (269 main + 48
Season of Snowfall) and 157 dishes.
Compare identities, not page counters. Harvest forms, growing plants and seeds
have different IDs; the harvest ID is used for crop specimens. Existing links
to the ten ordinary crops are retained, not counted twice. This browser also
retains established ingredient references and flowers even if a reference
lists fewer records. All 317 Omnidex creature icons (269 main + 48 Season of
Snowfall standalone PNGs archived from the upstream `planet_wiki` /
`xbgd.pid.im` / `mumu-petitplanet.com` release dataset) are served locally from
`public/assets/creatures/` with zero third-party image hotlinks at runtime; see
`ARTWORK.md` for asset provenance and rights boundaries.

* [Crop specimens](https://xbgd.pid.im/gardening/crops/),
  [plant table](https://qingyanghuabendan.github.io/xbgd-wiki/p06.html) and
  [Petit Planet Wiki](https://petitplanet.wiki/Crops):
  all 85 codex crops (17 families x 5 tiers) match across all three sources with
  zero maturity/harvest mismatches. Ordinary crops are confirmed blue tier
  (Uncommon) across in-game screenshots, the plant table and the wiki. Each
  crop carries verified Omnidex numbers (`001`–`085`), collection scores
  (`+5`/`+10`/`+15`/`+30`), origin galaxy, maturity days, harvest counts,
  growth stages and verified descriptions; personal cumulative obtained counts
  from player screenshots are never stored as universal static fields.
* [Gathering](https://xbgd.pid.im/gathering/): all 20 codex environmental plants
  and all 4 codex foraged materials (`50000` Wildgrass, `50130` Shiitake,
  `50131` Enoki, `50132` Oyster Mushroom) match uniquely once non-codex
  (`data-outside-codex`) and non-plant material variants are excluded. Together
  with 85 crops and 93 codex flowers, all 202 official codex plants are covered;
  2 unillustrated non-codex zinnias and 1 non-codex Bamboo Shoot ingredient
  (`#plants/shoot`) are retained for existing deep-link compatibility (205 total
  plant entries).
* [Blue-tier creature minimum confirmation]: In-game verification by the site
  owner confirmed that aquatic, land, and coastal creatures all start at blue
  tier (no white/common tier in any creature category). In addition to the 25
  previously upgraded aquatic species, all 39 remaining white-labeled land (23)
  and coastal (16) creatures were updated to blue tier, the 6 lowest-tier
  species among the newly reconciled 31 main entries (`41292`, `44100`, `44063`,
  `44065`, `44113`, `43067`) and all 11 lowest-tier Season of Snowfall species
  were entered directly as blue tier. Zero white-tier creatures or dishes remain
  across the guide.
* [Creature roster](https://xbgd.pid.im/creatures/page/all/) and
  [conditions](https://qingyanghuabendan.github.io/xbgd-wiki/p05.html):
  all 317 Omnidex creatures — 269 main creatures plus all 48 Season of Snowfall
  (Hexia Zone H84) seasonal creatures (139 aquatic across 11 groups including
  *Over the Flowing Streams: Snowfall* and *Over the Abyssal Deeps: Snowfall*,
  96 land across 9 groups including *Entomic Chorus of the Forest: Snowfall*,
  and 82 coastal across 7 groups including *Where the Tides Break: Snowfall*) —
  are recorded in `src/creature-records.json` with locally hosted standalone PNG
  icons (`317/317`), verified body length ranges (`317/317`), max sell prices
  (`317/317`), blue-minimum rarities (zero white tier), and bilingual names and
  catch conditions cross-checked across `xbgd.pid.im` (`1.0.0-62938ee91d09`),
  `mumu-petitplanet.com`, `petitplanetdex.com`, and `p05.html`.
  Snowfall-exclusive scenery plants Welcoming Pine (`50366`) and Heavenly Bamboo
  Shrub (`51016`) are tagged with `origin: "snowfallislet"` alongside Blueberry
  (`120207`–`120211`); all 7 Ice Flower cultivars, 157 Omnidex dishes (including
  all 5 Season of Snowfall dishes and 6 blueberry dishes), and 3 Season of
  Snowfall neighbors (`medowlyn`, `heyu`, `rebella`) were audited and confirmed
  complete with zero missing codex records.
* [Cooking cards](https://xbgd.pid.im/cooking/): see RECIPE-AUDIT.md. All 157
  Omnidex dishes now carry corroborated finished-dish grades (59 blue, 60
  purple, 38 gold; zero white or unresolved grades), stamina values, and
  difficulty classifications, including reconciled release data for Granny's
  Veggie Fried Rice (`2110062`, purple, +110 stamina) and Field & Orchard Salad
  (`2110033`, blue, +60 stamina).
* [Shrubs and environmental plants](https://xbgd.pid.im/gathering/): all 20
  codex environmental plants carry bilingual descriptions, obtain methods, and
  tree/shrub subtypes. The 13 trees list verified chop drops, while the 7
  ornamental shrubs (`50232`, `50235`, `50274`, `51002`, `51006`, `51011`,
  `51016`) explicitly record shovel dig-up/planting with no timber chop drops
  rather than fabricating material drops.
* [Glen's profile](https://xbgd.pid.im/neighbors/3/) identifies the character
  and a portrait, but does not establish a reusable license for that image.
  Keep an explicit missing-portrait state rather than reuse art of another
  character or present the shop icon as a likeness.

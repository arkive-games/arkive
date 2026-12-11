# December 11 handbook reconciliation

The owner's in-game counters are 202 plants, 269 creatures and 157 dishes.
Compare identities, not page counters. Harvest forms, growing plants and seeds
have different IDs; the harvest ID is used for crop specimens. Existing links
to the ten ordinary crops are retained, not counted twice. This browser also
retains established ingredient references and flowers even if a reference
lists fewer records. All 269 main Omnidex creature icons (including 58
standalone PNGs archived in this batch from the upstream `planet_wiki` /
`xbgd.pid.im` release dataset) are served locally from `public/assets/creatures/`
with zero third-party image hotlinks at runtime; see `ARTWORK.md` for asset
provenance and rights boundaries.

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
  and coastal (16) creatures were updated to blue tier, and the 6 lowest-tier
  species among the newly reconciled 31 entries (`41292`, `44100`, `44063`,
  `44065`, `44113`, `43067`) were entered directly as blue tier. Zero white-tier
  creatures or dishes remain across the guide.
* [Creature roster](https://xbgd.pid.im/creatures/page/all/) and
  [conditions](https://qingyanghuabendan.github.io/xbgd-wiki/p05.html):
  all 269 main Omnidex creatures (115 aquatic, 84 land, 70 coastal; excluding
  seasonal and non-codex cards) are now recorded in `src/creature-records.json`
  with locally hosted standalone PNG icons (`269/269`), verified body length
  ranges (`269/269`), max sell prices (`269/269`), and bilingual names and catch
  conditions. The 6 previously flagged cross-source discrepancies (`41013` Rice
  Fish, `41010` Rose Danio, `41279` Bluecheek Butterflyfish, `41052` Blackfin
  Pearlfish, `41119` Spaghetti Eel, `43005` Ornate Rock Lobster) were resolved
  by cross-checking release client data across `xbgd.pid.im`, `mumu-petitplanet.com`,
  `petitplanetdex.com`, and `p05.html`.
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

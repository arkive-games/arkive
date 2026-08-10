# Lost Ark accessory cards — design

**Date:** 2026-08-11
**Status:** IMPLEMENTED 2026-08-11 — one revision, below
**App:** `frontend/apps/lostark`, `tools/apps/lostark`, `data-lostark`

## Revision — the affix pool is not per accessory

This spec planned to filter each card's three affix selects to that accessory's own pool, read
from its `UpgradeOptionId`. The data does not support it, and the shape is worth recording because
it looks like it should.

Each slot's upgrade option offers ten affix groups of three tiers. Four are slot-specific, and
only those carry display text; the other six are shared across all three slots as bare `Type=2`
stat rows. The slot-specific ones do not share a row type:

| Slot | Its affix rows | In BattlePoint Type 17? |
| --- | --- | --- |
| necklace | `Type=4` (`KeyIndex` 621000000-2, 对敌人造成的伤害), `Type=29` | **yes** — these are the 12 damage-dealer ids |
| earring | `Type=50` (队友恢复效果), `Type=51` (队友护盾效果) | no |
| ring | `Type=54` (我军攻击力强化), `Type=59` (我军伤害量强化) | no |

So the twelve ids the engine scores for a damage dealer are *all* necklace rows, and the earring
and ring affixes appear nowhere in `EFTable_BattlePoint` at all. The support role's twelve scored
ids (6000-6032) are worse: a separate id space with no row in `ItemGradeOptionRandom` and no text
in any table, so they cannot even be named, let alone assigned to a slot.

Filtering per slot would therefore have to invent the mapping. Instead the cards keep offering the
existing role-keyed list from `accessory_line_values` — unchanged scoring — and the emitter ships
the names for the ids that *can* be resolved. The damage-dealer role gains the game's own
sentences; the support role keeps bare percentages, which is what it had before.

Consequences worth stating plainly: the calculator lets a damage dealer put a necklace affix on a
ring, because it has no evidence for which affixes a ring may carry. Naming the support ids and
deriving a real per-slot pool both remain open.

## Goal

Replace the calculator's accessory section — today 15 bare `<select>`s buried two thirds of the
way down the page, whose only option labels are `+2.34%` — with five cards in one row, placed
directly under 装备. Each card carries the accessory's own name and icon, its main stat and
vitality, a derived quality, and its three affix lines named the way the game names them.

The section also fixes a real miscalculation: `engine.ts` never adds accessory stats at all.

## Where the data comes from

Accessories are `EFTable_Item` rows with `Category` 10401 (项链), 10402 (耳环) or 10403 (戒指).
The 169 rows with `AccessoryUpgradeId > 0` are the ones a player can equip today; they span seven
item levels (500, 805, 1100, 1415, 1540, 1640, 1680).

The stat ranges are **not** in `EFTable_ItemQualityOption`. That table serves weapons and armour
only — 34,049 items reference it and **no accessory does** (`QualityOptionId` is 0 for all 1,938
accessory rows). The first pass of this investigation stopped there and wrongly concluded that
accessories have no quality. They do; the ranges live in `ItemGradeOptionRandom`, reached through
the upgrade table:

```
Item.AccessoryUpgradeId
  -> ItemAccessoryUpgrade (PrimaryKey = that id, SecondaryKey = upgrade step 0..3)
       .BaseOptionId     -> ItemGradeOptionRandom  = the accessory's own stats
       .UpgradeOptionId  -> ItemGradeOptionRandom  = the affix pool it roles from
```

`ItemGradeOptionRandom` rows for a base option, using the 1680 ancient necklace (`BaseOptionId`
6013) as the worked example:

| Row | Meaning | `Value` | `Deviation` | Range |
| --- | --- | --- | --- | --- |
| `Type=2 KeyStat=3/4/5` | main stat (Str/Agi/Int, listed once each, same numbers) | 17857 | 2679 | 15178 – 20536 |
| `Type=2 KeyStat=6` | vitality (Con) | 4103 | 349 | 3754 – 4452 |
| `Type=57 KeyIndex=1` | Ark Passive points | 13 | 2 | 11 – 15 |

Every such row carries `CalibrateMax = 100` — the client's own statement that quality runs 0–100.

Three independent checks say the `Value ± Deviation` reading is right:

1. `CalibrateMax = 100` states the scale outright.
2. The Ark Passive row resolves to 11–15, which is what an ancient accessory grants in game.
3. `ItemAccessoryOptionSelect.BaseStatValue` for the same item is exactly 17857 — the midpoint,
   i.e. the same `Value`.

`AdjustId = 50000` points at `ItemGradeOptionAdjust`, whose `Calibrate0010 … Calibrate9110`
columns are the **drop-weight distribution** over ten quality bands (200/180/150/110/200/200/110/
140/150/360, summing to 1800). It is how the game rolls a quality, not how quality maps to a
number. The mapping is linear, so quality inverts cleanly:

```
q = (stat - (Value - Deviation)) / (2 * Deviation) * 100      clamped to 0..100
```

Main stat and vitality are driven by the same `q`, so each inverts independently and the two
should agree — which makes disagreement a useful signal that a number was mistyped.

### Names and icons

Affix lines are the `Type=4` rows of the upgrade option. `KeyIndex` is the effect id that
`EFTable_BattlePoint` Type 17 already keys its amps by, so the 12 ids in
`battlepoint/dps.json:accessory_line_values` join straight onto a name and a grade:

| Field | Source | Example |
| --- | --- | --- |
| name | `ItemGradeOptionRandom.ReplaceDesc` -> `GameMsg` | 621000002 -> 对敌人造成的伤害+2.00% |
| grade | `ItemGradeOptionRandom.Grade` | 4 legend, 5 relic, 6 ancient |

The grade is what the reference site exposes as its 双金/双紫 presets. Accessory names come from
`Item.Name` (a `GameMsg` key) and icons from `Item.Icon` = `Acc` plus `Item.IconIndex`, sliced by
the existing `icons.py` atlas machinery.

One item level offers **two series**, not one — 1680 is 相迎终结 / 决战将至, 1640 is 悲壮觉悟 /
庄严决意 — and the rest of the rows at that level are same-named binding variants. Series and icon
correspond one to one (相迎终结项链 is `Acc#214`, 决战将至项链 is `Acc#215`), and the two series
can carry different stat ranges, so the series is a real choice rather than a cosmetic one.

## Data contract

New module `tools/apps/lostark/accessories.py` emits `data-lostark/accessories/options.json`:

```jsonc
{
  "slots": ["necklace", "earring", "ring"],     // Category 10401 / 10402 / 10403
  "items": [
    {
      "id": "224400050",
      "slot": "necklace",
      "itemLevel": 1680,
      "grade": 6,
      "name_key": "tip.name.item_213400210",
      "icon_slug": "acc_214",                   // null when the atlas ships no frame
      "mainStat": { "value": 17857, "deviation": 2679 },
      "con":      { "value": 4103,  "deviation": 349  },
      "arkPassive": { "value": 13, "deviation": 2 },
      "lines": ["621000000", "621000001", "621000002"]
    }
  ],
  "lines": {
    "621000002": { "name_key": "tip.desc.accupgrade_combat_damage_1", "grade": 6 }
  }
}
```

Rules the emitter follows:

- Only `AccessoryUpgradeId > 0` items ship; the rest cannot be equipped.
- The stat rows are read at the **top upgrade step** (max `SecondaryKey` for that
  `AccessoryUpgradeId`). Lower steps are not modelled — see Non-goals.
- Items identical in (slot, item level, name, stat ranges) collapse to one entry, which is what
  reduces an item level's dozen rows to its two series.
- A name key that does not resolve in every shipped locale fails the emit rather than shipping a
  blank label, matching `locales.resolve(missing="raise")` elsewhere in this pipeline.
- Icons are sliced into `frontend/apps/lostark/public/accessories/`. This app has no `resource`
  repo — engraving icons already live under `public/` the same way.

## Frontend

### Loadout

`accessoryLines: string[15]` becomes:

```ts
interface AccessorySlot {
  itemId: string          // '' when the slot is empty
  mainStat: number        // as typed by the player; 0 = unset
  con: number
  lines: [string, string, string]
}
// five slots, in the game's own order: necklace, earring x2, ring x2
accessories: AccessorySlot[]
```

`parseLoadout` migrates a stored v1 loadout by chunking the flat 15 into 5 x 3 and leaving
`itemId`/`mainStat`/`con` empty, so an existing saved build keeps its affixes and its score. Lines
that are not in the new pool go through the existing `rejected` channel rather than being dropped
silently.

### Component

`AccessoryCards.tsx`, rendered immediately after the 装备 section, `grid-cols-5` on desktop and
degrading on narrow viewports. Per card:

- one accessory `SearchSelect`, options grouped by item level and labelled with the game's name
  plus its icon — one pick fixes item level, series, icon and stat ranges together
- 主属性 and 体力 number inputs
- a read-only quality badge, from the formula above; when the two inversions disagree by more than
  a point the card shows both rather than picking one
- three affix selects labelled with the resolved game text (对敌人造成的伤害+2.00%) instead of a
  bare percentage — see the revision note for why they are not filtered per accessory

### Engine

`engine.ts:377` currently computes `mainStat` from armour alone plus a flat 477, and `vitality`
from armour alone. Neither includes accessories, so a full set of five is missing from every
score — a single 1680 necklace alone carries 17,857 main stat. Both totals gain the accessory
sum. `MAIN_STAT_FLAT` stays as it is: at 477 it plainly is not standing in for accessories.

## Testing

- `tools/apps/lostark/tests/test_accessories.py` — every shipped item has a non-empty main-stat
  and vitality range; every affix id in `battlepoint` `accessory_line_values` resolves to a name;
  the top-step base option is the one read; the 1680 necklace matches the worked example above.
- `calc/engine.test.ts` — accessory main stat moves `baseAttack`; accessory vitality moves the
  support heal component.
- `lib/loadout.test.ts` — a v1 loadout migrates to five slots with its affixes intact.

## Non-goals

- **Upgrade steps.** 1640 accessories step 0..3 with `Value` rising 15357 -> 17857. Modelling only
  the top step means a player who has not finished upgrading reads a quality that is too low. This
  is a deliberate simplification, and the reason the emitted contract keeps the step out of the id
  rather than baking it in — adding it later is additive.
- **Ark Passive points.** The range is emitted because it comes free with the same rows, but
  nothing consumes it yet.
- **Quality as an input.** Quality is derived only. Typing a quality to get stats is the inverse
  direction and is not built. `statAt` exists (it is how the tests generate honest stat pairs) but
  nothing in the UI calls it.
- **A per-slot affix pool**, and **names for the support role's twelve affix ids** — see the
  revision note.

## Verified

- 169 equippable rows -> 36 offers; every one has both stat ranges; nothing dropped.
- The 1680 necklace reads 17857 ± 2679 / 4103 ± 349 / 11–15 Ark Passive points at its top step,
  and the app shows those ranges as the input placeholders.
- Typing 19000 main stat on that necklace moves the score's main stat from 284,958 to 303,958
  (+19,000 exactly) and base attack from 68,927.57 to 71,188.41 — the miscalculation this fixes.
- Quality reads 71.3 from 19000, and 19000 paired with a vitality of 3800 shows `71.3 / 6.6` in
  orange rather than silently picking one.
- All twelve damage-dealer affixes render as the game's own text.
- 184 tools tests, 51 frontend tests, typecheck, lint and build all pass; five cards in one row at
  1600px, one column at 390px with no horizontal overflow.

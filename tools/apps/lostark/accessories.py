"""EFTable_Item -> the accessories the calculator offers, with their stat ranges.

An accessory is an ``Item`` row in one of three categories -- 10401 necklace,
10402 earring, 10403 ring. The 169 with ``AccessoryUpgradeId > 0`` are the ones a
character can equip; the rest are legacy rows the upgrade system never adopted.

**Where the stat ranges are NOT.** ``EFTable_ItemQualityOption`` is the obvious
candidate and the wrong one: 34,049 items reference it through
``Item.QualityOptionId`` and **no accessory is among them** -- every one of the
1,938 accessory rows has ``QualityOptionId = 0``. That table serves weapons and
armour, whose quality moves ``MinDam``/``MaxDam``.

The accessory ranges live in ``ItemGradeOptionRandom``, reached through the
upgrade table::

    Item.AccessoryUpgradeId
      -> ItemAccessoryUpgrade  (PrimaryKey = that id, SecondaryKey = step 0..3)
           .BaseOptionId       -> ItemGradeOptionRandom = this accessory's stats
           .UpgradeOptionId    -> ItemGradeOptionRandom = the affix pool

and each stat is one row of ``Value`` +/- ``Deviation``:

===================== ================================ ===== =========
Row                   Meaning                          Value Deviation
===================== ================================ ===== =========
``Type=2 KeyStat=3``  main stat, Str spelling          17857      2679
``Type=2 KeyStat=4``  main stat, Agi spelling (same)   17857      2679
``Type=2 KeyStat=5``  main stat, Int spelling (same)   17857      2679
``Type=2 KeyStat=6``  vitality (Con)                    4103       349
``Type=57 KeyIndex=1`` Ark Passive points                 13         2
===================== ================================ ===== =========

for the 1680 ancient necklace. A class wears exactly one of Str/Agi/Int and the
three rows always carry identical numbers (asserted in :func:`extract`), so one
``mainStat`` range is emitted rather than three.

Every such row carries ``CalibrateMax = 100`` -- the client stating that quality
runs 0 to 100 -- and the mapping from quality to value is linear, so a typed main
stat inverts to a quality. ``AdjustId = 50000`` is *not* that mapping: its
``Calibrate0010``..``Calibrate9110`` columns are the drop-weight distribution over
ten quality bands (200/180/150/110/200/200/110/140/150/360, summing to 1800),
i.e. how the game rolls a quality, not how a quality becomes a number.

Three independent checks say the ``Value +/- Deviation`` reading is right: the
``CalibrateMax`` column states the scale; the Ark Passive row resolves to 11-15,
which is what an ancient accessory grants in game; and
``ItemAccessoryOptionSelect.BaseStatValue`` for the same item is exactly 17857,
the midpoint.

**Only the top upgrade step is read.** 1640 accessories step 0..3 with the main
stat rising 15357 -> 17857, and modelling one step means a part-way character
reads a quality that is too low. That is a deliberate simplification; the step is
kept out of the emitted id so adding it later is additive.

**The affix pool is not emitted per accessory.** Each slot's ``UpgradeOptionId``
offers ten affix groups of three tiers, but only four of them are slot-specific
and carry display text, and the shapes differ by slot: the necklace's damage
affixes are ``Type=4`` rows whose ``KeyIndex`` is exactly the effect id
``EFTable_BattlePoint`` Type 17 scores for a damage dealer, while the earring
(``Type=50``/``51``) and ring (``Type=54``/``59``) affixes appear nowhere in
BattlePoint at all. The support role's twelve scored ids (6000-6032) are a
separate id space with no row in this table and no text anywhere. So the affix
*names* this module emits cover the ids the engine can actually score, and the
calculator keeps offering its existing role-keyed list rather than a per-slot
pool it cannot source honestly.
"""

from __future__ import annotations

from collections import defaultdict
from pathlib import Path

from . import icons
from .db import Tables

# Item.Category. The client has no enum name for these; they are fixed by the
# three accessory slots and verified by the item names they carry.
SLOTS = {10401: "necklace", 10402: "earring", 10403: "ring"}

# ItemGradeOptionRandom.Type
_TYPE_STAT = 2
_TYPE_EFFECT = 4
_TYPE_ARK_PASSIVE = 57

# ItemGradeOptionRandom.KeyStat, for Type 2 rows.
_MAIN_STAT_SPELLINGS = (3, 4, 5)  # Str / Agi / Int, one row each, same numbers
_CON = 6


def _stat_range(rows: list[dict], key_stats: tuple[int, ...]) -> dict[str, int] | None:
    """The ``Value``/``Deviation`` pair shared by ``key_stats``, or ``None``.

    Raises when the spellings disagree: a class wears one of Str/Agi/Int and the
    calculator emits a single range, so a divergence would silently pick one.
    """
    found = {
        (row["Value"], row["Deviation"])
        for row in rows
        if row["Type"] == _TYPE_STAT and row["KeyStat"] in key_stats
    }
    if not found:
        return None
    if len(found) > 1:
        raise ValueError(f"main-stat spellings disagree: {sorted(found)}")
    value, deviation = found.pop()
    return {"value": value, "deviation": deviation}


def _ark_passive(rows: list[dict]) -> dict[str, int] | None:
    for row in rows:
        if row["Type"] == _TYPE_ARK_PASSIVE:
            return {"value": row["Value"], "deviation": row["Deviation"]}
    return None


def icon_slug(icon: str, index: int) -> str:
    """A file-name slug for an accessory icon: ``Acc`` + 214 -> ``acc_214``.

    Keyed by the sprite rather than by the item, because a whole series shares one
    sprite -- 1680's two necklace series are ``Acc#214`` and ``Acc#215`` -- so this
    both dedupes the written files and keeps them addressable from the dataset.
    """
    return f"{icon.lower()}_{index}"


def affix_names(tables: Tables) -> dict[str, dict[str, object]]:
    """``{effect_id: {"name_key", "grade"}}`` for the affixes with display text.

    From the ``Type=4`` rows of every accessory upgrade option. ``KeyIndex`` is the
    effect id ``EFTable_BattlePoint`` Type 17 keys a damage dealer's amps by, so
    these join straight onto ``battlepoint``'s ``accessory_line_values`` and turn a
    bare percentage into the game's own sentence.

    An id can appear at more than one grade (621000000 is offered on both relic and
    ancient); the lowest is kept, since the text is identical and the grade is only
    used to colour the option.
    """
    out: dict[str, dict[str, object]] = {}
    for row in tables.read("ItemGradeOptionRandom"):
        if row["Type"] != _TYPE_EFFECT or not row["ReplaceDesc"]:
            continue
        key = str(row["KeyIndex"])
        grade = row["Grade"]
        previous = out.get(key)
        if previous is None or grade < previous["grade"]:
            out[key] = {"name_key": row["ReplaceDesc"], "grade": grade}
    return out


def extract(tables: Tables) -> dict[str, object]:
    """Every equippable accessory, deduplicated to one entry per distinct offer.

    An item level ships a dozen rows per slot but only two *series* -- 1680 is
    相迎终结 / 决战将至 -- the rest being binding and acquisition variants that
    are identical in name, icon and stats. They collapse to one entry, keyed by
    everything a player can perceive, so the selector offers two options rather
    than twelve indistinguishable ones.
    """
    upgrades: dict[int, list[dict]] = defaultdict(list)
    for row in tables.read("ItemAccessoryUpgrade"):
        upgrades[row["PrimaryKey"]].append(row)

    options: dict[int, list[dict]] = defaultdict(list)
    for row in tables.read("ItemGradeOptionRandom"):
        options[row["PrimaryKey"]].append(row)

    by_identity: dict[tuple, dict[str, object]] = {}
    unstatted: list[str] = []
    accessory_rows = sorted(
        (
            row
            for row in tables.read("Item")
            if row["Category"] in SLOTS and row["AccessoryUpgradeId"]
        ),
        key=lambda row: row["PrimaryKey"],
    )
    for row in accessory_rows:
        steps = upgrades.get(row["AccessoryUpgradeId"])
        if not steps:
            unstatted.append(str(row["PrimaryKey"]))
            continue
        # The top step is the fully upgraded accessory -- see the module docstring.
        top = max(steps, key=lambda step: step["SecondaryKey"])
        base = options.get(top["BaseOptionId"], [])
        main = _stat_range(base, _MAIN_STAT_SPELLINGS)
        con = _stat_range(base, (_CON,))
        if main is None or con is None:
            unstatted.append(str(row["PrimaryKey"]))
            continue

        # Deliberately NOT keyed by the icon. Some rows pair one series' name with
        # the other's sprite -- 224400020 is named 相迎终结项链 but carries
        # 决战将至's Acc#215 -- and a player picks by name, so keying on the icon
        # would offer two options that read identically. Rows are walked in
        # PrimaryKey order, so the representative is the lowest id, whose sprite is
        # the one its own name was minted with.
        identity = (
            row["Category"],
            row["BalanceLevel"],
            row["Name"],
            main["value"],
            main["deviation"],
            con["value"],
            con["deviation"],
        )
        if identity in by_identity:
            continue
        by_identity[identity] = {
            "id": str(row["PrimaryKey"]),
            "slot": SLOTS[row["Category"]],
            "itemLevel": row["BalanceLevel"],
            "grade": row["Grade"],
            "name_key": row["Name"],
            "icon": row["Icon"],
            "icon_index": row["IconIndex"],
            "icon_slug": icon_slug(row["Icon"], row["IconIndex"]),
            "mainStat": main,
            "con": con,
            "arkPassive": _ark_passive(base),
        }

    items = sorted(
        by_identity.values(),
        key=lambda item: (-item["itemLevel"], item["slot"], item["id"]),
    )
    return {
        "slots": list(SLOTS.values()),
        "items": items,
        "lines": affix_names(tables),
        # Not silently dropped: an accessory the upgrade tables do not reach has
        # no stat range, so it cannot be offered.
        "unstatted": sorted(unstatted),
    }


def localization_keys(payload: dict[str, object]) -> list[str]:
    """Every GameMsg key the emitted accessories reference."""
    keys = [item["name_key"] for item in payload["items"]]
    keys.extend(line["name_key"] for line in payload["lines"].values())
    return keys


def write_icons(
    payload: dict[str, object], atlas_root: Path, icon_info: Path, out_dir: Path
) -> tuple[list[str], list[str]]:
    """Write one ``<icon_slug>.png`` per distinct accessory sprite.

    Returns ``(written, missing)`` slugs. Sprites are written at the game's own
    size and the frontend scales them, matching ``engravings.write_icons``.
    """
    from PIL import Image

    sprites = icons.sprite_table(icon_info)
    pages = icons.pages(atlas_root)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    wanted = {item["icon_slug"]: item for item in payload["items"]}
    written: list[str] = []
    missing: list[str] = []
    for slug in sorted(wanted):
        item = wanted[slug]
        found = icons.locate(sprites, pages, item["icon"], item["icon_index"])
        if found is None:
            missing.append(slug)
            continue
        page, box = found
        with Image.open(page) as image:
            image.convert("RGBA").crop(box).save(out_dir / f"{slug}.png")
        written.append(slug)
    return written, missing

"""Emit the equipment side of the 非凡评分 calculator into ``data-gmzz``.

Run from ``tools/``::

    uv run python -m gmzz.equipment

The rating panel's 装备 group is four of its fourteen items — 装备基础, 装备词条,
装备强化, 套装效果 — and all four are properties of the same eight worn pieces.
This emits what the page needs to model a piece: the items themselves, the
enhancement ladder, the suit tiers, the reforge affix pool, and the 烙印.

**Unlike the rest of the rating data, three of these four parts have a score in
the client.** `非凡评分` itself is server-side (see `gmzz.score`), but the
per-part *contribution* turns out to be a plain sum of `Mark` columns, and that
is checkable against the game:

- `EquipmentGrowBodyEnhanceData` gives every stage `Mark: 80`, and a +3 weapon
  in game reads `评分 5915(+240)` — exactly 3 x 80.
- The same weapon's enhancement stats read `攻击 +60, 最大生命 +258`, and
  `EquipmentGrowEnhancePropData` gives its body `AtkMin/AtkMax +20, MaxHp +86`
  per stage — exactly 3 x each.
- `EquipmentWordRandomWordData.Mark` is a normalized cross-stat value score
  (1000 Mark buys 攻击 382 or 技能增强 80), negative on 污染 affixes.
- `ItemNewData` carries `Mark` per item, and the weapon 无形之编排's is 2430 —
  the exact 基础 figure on its card.

That agreement is why `Mark` is emitted as the score input it appears to be.
The 重塑 tab is the sum of the affixes' integer Marks plus a flat
`100·n·(n+1)` for `n` extraordinary affixes (two or more); the grace's own
`Score` column is not in it. Reproduced exactly on four weapons read off the
game — 3485, 2282, 5285 and 4180 — once the extraordinary ladder below is used.
The boots' 基础 is still 119 short of their card; that gap is real and not
papered over.

**Export from the hot-patched client, not the install.** The install is the
base build (2018737); every patch since sits in ``Saved/kscache`` and 273
Excel tables differ, ``EquipmentWordRandomWordData`` among them — its 非凡
ladder went from Mark 550..1000 by 50 to 415..1000 by 65, which is where every
value read off live gear sits. ``gmzz.kscache`` assembles the patched view for
uex; point the export at that (see the README) or the affix ladders emitted
here are a build behind and the reforge page's totals miss by up to five.

Joins worth writing down, because none are guessable:

- **`ItemNewData` is the equipment table.** `EquipmentData` loads with zero rows.
  An item's `subType` is an `EquipmentTypeData` **ID**, which carries the slot
  and that slot's base-stat keys — so `subType` is the only bridge from an item
  to its slot.
- **`EquipmentUniqueData` is the 烙印** (a named special effect: 好孩子,
  与我同行, 罗塞尔护符). An item's `UniqueID` is the brand it wears; the brand's
  own `productItemId` is **not** the reverse link but the item the brand's
  wearer upgrades into (烙印 10032 on the 35装等 温暖的皮靴 points at the 62装等
  one). The fields are named `Suit*` but have nothing to do with suits.
- **`ItemNewData` ships gear the game has not released.** Two shapes, both
  dropped: rows with an empty `ShowCondition` (`Order 999`, names like 武器橙75
  and 测试S4装备) are slot placeholders the client never lists; rows wearing a
  烙印 whose effect reads 该效果已被隐秘 are next season's copies of live items
  (TC 64–69 猩红之啸, `pvp烙印66`, 罗塞尔装备). Neither can be equipped, so
  neither belongs in a picker. Day-gated rows (`ShowCondition [101, 29]`) are
  scheduled season content and are kept.
- **Enhancement is keyed by "body", not slot.** `EquipmentGrowBodyConfigData`
  maps a body id to its slot and season; `EquipmentGrowEnhancePropData` and
  `EquipmentGrowBodyEnhanceData` are keyed by that same body id. One slot has
  several bodies, one per season, so the season has to be carried through or the
  page silently mixes ladders from different seasons.
- **`ItemNewData.Tag` is the 冒险/竞技 mark**: 1 with `TagName` 冒险, 2 with
  竞技 — the PVE and PVP icons `ItemNml` puts on the item tile (`ItemTagData`
  412/413). It agrees with the suit's `SuitTag` on every suit piece and is the
  only mark the unaffiliated ones have.
- **Affix tier is the group id's tail**: 01–12 普通, 21–32 非凡, 41–52 污染,
  61–63 the 途径/怪物专攻 specials. `Set 4` is the current gear tier; Sets 1–3
  are legacy and cap at Mark 114.
"""

from __future__ import annotations

import argparse
import collections
import json
import re
from pathlib import Path

from .common import is_nonempty_file, write_json
from .env import excel_dir, require_dir
from .score import mode_bonus
from .tables import load_strings, load_table, resolve_text, unresolved_ids
from .version import stamp_version

OUT_FILE = "equipment/equipment.json"

SLOT_TABLE = "EquipmentSlotData"
TYPE_TABLE = "EquipmentTypeData"
ITEM_TABLE = "ItemNewData"
BRAND_TABLE = "EquipmentUniqueData"
MYTH_TABLE = "EquipmentMythData"
BODY_TABLE = "EquipmentGrowBodyConfigData"
STAGE_TABLE = "EquipmentGrowBodyEnhanceData"
STAGE_PROP_TABLE = "EquipmentGrowEnhancePropData"
SUIT_TIER_TABLE = "EquipmentGrowBodySuitData"
SUIT_TABLE = "EquipmentSuitData"
FORMULA_TABLE = "FormulaData"
PROP_MODE_TABLE = "FightPropModeData"
PROP_SET_TABLE = "FightPropModeSetData"
PROFESSION_TABLE = "TransferPathProfessionData"
WORD_TABLE = "EquipmentWordRandomWordData"
GROUP_TABLES = ("EquipmentWordRandomGroupData", "EquipmentWordInitRandomGroupData")

#: The score a suit's piece-count effect is worth, by the effect's level (1 = two
#: pieces, 2 = three) — ``FormulaData`` rows of the shape ``return 201*($1 -49)``,
#: where ``$1`` is the gear level the effect runs at.
SUIT_SCORE_FORMULAS = {1: "EQUIP_SUIT_LEVEL_SCORE_1", 2: "EQUIP_SUIT_LEVEL_SCORE_2"}
#: `FightPropModeData.ShowType` of a stat the client prints as a percentage
#: (压制 and 抵抗: 0.015 reads 1.5%); 0 is a plain number.
PERCENT_SHOW_TYPE = 1
_LINEAR_FORMULA = re.compile(r"^\s*return\s+(?P<slope>\d+(?:\.\d+)?)\s*\*\s*\(\s*\$1\s*-\s*(?P<origin>\d+)\s*\)\s*$")

#: The gear tier the current season rolls. Sets 1-3 are legacy ladders.
CURRENT_SET = 4
#: Affix tier by the group id's last two digits.
TIER_BY_TAIL = [(1, 12, "normal"), (21, 32, "extraordinary"), (41, 52, "contaminated"), (61, 63, "special")]
#: Effect texts a 烙印 row carries before it is written: the designer's stand-in
#: (描述文本N) and the client's "hidden for now" notice on unreleased gear.
UNWRITTEN_EFFECTS = ("描述文本", "该效果已被隐秘")

_TAG = re.compile(r"<[^>]+>")
#: `{1,N,text}` is text the client shows only while state N holds — 烙印 effects
#: open with `{1,2,（烙印已失效）}` and carry `{1,4,（已经激活）}` — and
#: `{2,…,Key}` is a live value such as the wearer's current 污染值. A page with no
#: character state can show neither, so conditionals go and a live-value line goes
#: whole, label and all.
_CONDITIONAL = re.compile(r"\{1,\d+,[^}]*\}")
_LIVE_VALUE = re.compile(r"\{2,[^}]*\}")


def _rows(payload) -> list:
    return list(payload.values()) if isinstance(payload, dict) else list(payload)


def _plain(text: str) -> str:
    """Client markup stripped — `<Mark>250</>` reads as 250."""
    text = _CONDITIONAL.sub("", _TAG.sub("", text or ""))
    return "\n".join(line for line in text.split("\n") if not _LIVE_VALUE.search(line)).strip()


def tier_of(group_id: int) -> str:
    tail = group_id % 100
    for low, high, name in TIER_BY_TAIL:
        if low <= tail <= high:
            return name
    raise RuntimeError(f"affix group {group_id} has tail {tail}, which is in no known tier band")


def slots(excel: Path, strings: dict) -> list[dict]:
    """The 12 slots, in the reforge screen's order."""
    return sorted(
        (
            {"id": r["ID"], "name": r["Name"], "order": r["OrderRandom"], "seasons": list(r["Season"])}
            for r in _rows(resolve_text(load_table(excel, SLOT_TABLE), strings))
        ),
        key=lambda s: s["order"],
    )


def types(excel: Path, strings: dict) -> list[dict]:
    """Equipment subtypes. An item's ``subType`` is one of these ids.

    ``BasicPropName`` names the stat keys that are this subtype's base stats and
    ``BasicPropAppear`` their display labels — but the two are **not** the same
    length: a weapon has 5 keys against 4 labels, because ``AtkMin_N`` and
    ``AtkMax_N`` share the label 攻击 and render as one ``min~max`` row. So they
    are emitted as they come and the page pairs them, rather than being zipped
    here into a mapping that would be wrong for every weapon.
    """
    return sorted(
        (
            {
                "id": r["ID"],
                "name": r.get("TypeName"),
                "slot": r["EquipSlot"],
                "baseStatKeys": list(r.get("BasicPropName") or []),
                "baseStatLabels": list(r.get("BasicPropAppear") or []),
                # Class ids this subtype is restricted to; empty means unrestricted.
                "classLimit": [int(c) for c in (r.get("ClassLimit") or [])],
            }
            for r in _rows(resolve_text(load_table(excel, TYPE_TABLE), strings))
        ),
        key=lambda t: t["id"],
    )


def professions(excel: Path, strings: dict, type_rows: list[dict]) -> list[dict]:
    """The seven playable pathways, and which weapon subtype each one uses.

    A weapon subtype is locked to exactly one class by
    ``EquipmentTypeData.ClassLimit``, so the weapon list a player can actually
    equip is a sixth of the whole — 462 items across the eight slots is
    unusable in one picker without this filter.

    ``ClassLimit`` is the only link, and it points the other way (subtype ->
    class), so the mapping is inverted here rather than left to the page.
    Subtype 300 (the generic 武器) has no ``ClassLimit`` and belongs to nobody;
    class 1200004 (审判者途径) has no weapon subtype at all in this build. Both
    are emitted as they are rather than smoothed over.
    """
    weapons: dict[int, list[int]] = collections.defaultdict(list)
    for subtype in type_rows:
        for class_id in subtype.get("classLimit") or []:
            weapons[int(class_id)].append(subtype["id"])

    out = []
    paths = resolve_text(load_table(excel, PROFESSION_TABLE), strings)
    for row in _rows(paths):
        if "ID" not in row:
            # Transfer art is keyed by gender since S2; pathway names live on the sequence.
            variant = row["0"]
            sequence = load_table(excel, "ProfessionSequenceStartData")[str(variant["ID"])]
            row = {**variant, **resolve_text(sequence, strings)}
        out.append({
            "id": row["ID"],
            # `Name` is the pathway (太阳途径); `SequenceName` is the class the
            # player picks at creation (歌颂者). Both are shown.
            "name": row.get("Name"),
            "sequenceName": row.get("SequenceName"),
            "description": _plain(row.get("ProfessionDesc")),
            "disabled": bool(row.get("Disabled")),
            "weaponTypeIds": sorted(weapons.get(row["ID"], [])),
        })
    out.sort(key=lambda p: p["id"])
    return out


def items(
    excel: Path, strings: dict, types_by_id: dict[int, dict], unwritten_brands: set[int],
) -> list[dict]:
    """Equipment items out of ``ItemNewData``, joined to their slot via subType.

    The base stat values are **stored on the item row itself**, under keys named
    exactly by its subtype's ``BasicPropName`` — so an item carries e.g.
    ``AtkMin_N: 327, AtkMax_N: 607, MaxHp_N: 1960``. Nothing is computed: a
    62装等 weapon's numbers are literals, and `EquipmentData` (the table one
    would reach for) has zero rows.

    ``Mark`` on the row is the item's 装备基础 score. Verified: the weapon
    无形之编排 carries ``Mark: 2430`` and its card reads ``评分 2430+3725``. It is
    emitted as ``baseScore`` and the page treats it as a default rather than a
    fact, because the boots 温暖的皮靴 carry 2685 against a card reading 2804 —
    a 119 gap this pipeline cannot yet explain.

    Two kinds of row are gear the game has not released and are dropped: an
    empty ``ShowCondition`` marks the slot placeholders the client never lists
    (武器橙75, 测试S4装备 — ``Order 999``), and a ``UniqueID`` in
    ``unwritten_brands`` marks an item wearing a 烙印 the client still hides,
    which is how next season's copies of live items ship (TC 64–69 猩红之啸,
    ``pvp烙印66``, 罗塞尔装备). A day-gated ``ShowCondition`` is kept: that is
    scheduled content, not a test row.
    """
    out = []
    for row in _rows(resolve_text(load_table(excel, ITEM_TABLE), strings)):
        sub = row.get("subType")
        subtype = types_by_id.get(sub)
        if subtype is None:
            continue
        if not row.get("ShowCondition"):
            continue
        brand_id = row.get("UniqueID") or None
        if brand_id in unwritten_brands:
            continue
        # Zero-valued base props exist on every row and the game hides them.
        stats = [[key, row[key]] for key in subtype["baseStatKeys"] if row.get(key)]
        out.append({
            "id": row["ID"],
            "name": row["itemName"],
            "typeId": sub,
            "slot": subtype["slot"],
            "quality": row["quality"],
            "icon": row["icon"],
            # `TC` is the 装等 shown on the card; `lvReq` is the character gate.
            "gearLevel": row.get("TC"),
            "levelRequirement": row.get("lvReq"),
            "baseStats": stats,
            "baseScore": row.get("Mark"),
            "modeBonus": mode_bonus(row),
            "suitId": row.get("SuitID") or None,
            "setId": row.get("SetId"),
            # The 烙印 this item wears, an `EquipmentUniqueData` id.
            "brandId": brand_id,
            # The 冒险 (PVE) / 竞技 (PVP) mark the item card draws: `Tag` 1 or 2, and
            # `TagName` its wording. Carried by every suit piece and by 74 more
            # that belong to no suit, so the suit's own tag cannot stand in for it.
            "tag": row.get("Tag") or None,
            "tagName": row.get("TagName") or None,
            "flavour": _plain(row.get("itemDes") or ""),
        })
    out.sort(key=lambda i: i["id"])
    return out


def _unwritten(effect: str) -> bool:
    return not effect or any(marker in effect for marker in UNWRITTEN_EFFECTS)


def unwritten_brands(excel: Path, strings: dict) -> set[int]:
    """Ids of 烙印 rows whose effect the client will not show.

    Both the designer's ``描述文本N`` stand-in and the 该效果已被隐秘 notice mean
    the brand — and so any item wearing it — is not live. Kept separate from
    :func:`brands` because ``items`` needs the *dropped* set, and the other
    reason a brand is dropped (a ``2`` second-state variant) says nothing about
    the item.
    """
    return {
        row["ID"]
        for row in _rows(resolve_text(load_table(excel, BRAND_TABLE), strings))
        if _unwritten(_plain(row.get("SuitBrief1") or ""))
    }


def brands(excel: Path, strings: dict) -> list[dict]:
    """烙印 — a named special effect. Items point at it via their ``brandId``.

    The columns are named ``Suit*`` and are not suits. Rows whose name ends in
    ``2`` are the client's second-state variants and rows whose effect is
    unwritten (see :func:`unwritten_brands`) are not live, so both are dropped
    rather than shipped as real effects.
    """
    out = []
    for row in _rows(resolve_text(load_table(excel, BRAND_TABLE), strings)):
        name = row.get("SuitName1") or ""
        effect = _plain(row.get("SuitBrief1") or "")
        if not name or name.endswith("2") or _unwritten(effect):
            continue
        out.append({
            "id": row["ID"],
            "name": name,
            "effect": effect,
            "story": row.get("SuitStory") or "",
            # The item this brand's wearer upgrades into (温暖的皮靴 35 -> 62装等),
            # present on the handful of craftable brands. Not the wearer itself.
            "productItemId": row.get("productItemId"),
        })
    out.sort(key=lambda b: b["id"])
    return out


def myths(excel: Path, strings: dict) -> dict[int, dict]:
    """神话词条 — the named effect every quality-7 item carries, by item id.

    EquipmentMythData has one row per mythic item, keyed by the item's own id
    (not by a brand), so it is joined onto the item rather than shipped as a
    second kind of 烙印. WordDesc is the effect the card prints; the healing
    form's variant (WordDesc2) is kept beside it.
    """
    out = {}
    for row in _rows(resolve_text(load_table(excel, MYTH_TABLE), strings)):
        name = row.get("WordName") or ""
        effect = _plain(row.get("WordDesc") or "")
        if not name or not effect:
            continue
        out[row["ID"]] = {"name": name, "effect": effect, "healEffect": _plain(row.get("WordDesc2") or "")}
    return out


def enhancement(excel: Path, strings: dict) -> dict:
    """The 强化 ladder, per body (a slot within one season).

    Keyed by body rather than slot on purpose: a slot has one body per season and
    they are not interchangeable.
    """
    bodies = {r["ID"]: r for r in _rows(resolve_text(load_table(excel, BODY_TABLE), strings))}
    stages = resolve_text(load_table(excel, STAGE_TABLE), strings)
    props = {r["ID"]: r for r in _rows(resolve_text(load_table(excel, STAGE_PROP_TABLE), strings))}

    out = []
    for key, ladder in stages.items():
        body_id = int(key)
        body = bodies.get(body_id)
        if body is None:
            raise RuntimeError(f"{STAGE_TABLE} has body {body_id}, absent from {BODY_TABLE}")
        prop = props.get(body_id) or {}
        rungs = []
        for stage in sorted(ladder, key=lambda s: s["StageID"]):
            n = stage["StageID"]
            rungs.append({
                "stage": n,
                # The score this stage contributes. Verified: 3 stages = 240 in game.
                "mark": stage["Mark"],
                "modeBonus": mode_bonus(stage),
                # `[statKey, ?, amount]` — the middle field is 0 on every row.
                "stats": [[k, v] for k, _mid, v in (prop.get(f"Prop{n}") or [])],
                "consume": list(stage.get("Consume") or []),
                "firstConsume": list(stage.get("FirstConsume") or []),
            })
        out.append({
            "bodyId": body_id,
            "slot": (body.get("Slot") or [None])[0],
            "season": body.get("Season"),
            "year": body.get("Year"),
            "stages": rungs,
        })
    out.sort(key=lambda b: (b["slot"] or 0, b["season"] or 0))

    marks = {r["mark"] for b in out for r in b["stages"]}
    return {"bodies": out, "markPerStage": sorted(marks), "maxStage": max(len(b["stages"]) for b in out)}


def suit_mode_scores(row: dict, levels: list[int], formulas: dict, functions) -> list[dict]:
    """ItemTipsEquipSuit evaluates each reached effect at its own piece level."""
    def points(field, index, level):
        values = row.get(field) or []
        if isinstance(values, dict):
            ref = values.get(str(index + 1))
        else:
            ref = values[index] if index < len(values) else None
        if isinstance(ref, dict):
            name = formulas[ref["Value"]]["Name"]
            return functions[name.encode()](level)
        return ref or 0

    effects = []
    for index, _ in enumerate(row["BeSuitNum"]):
        scores = {}
        for level in levels:
            base = points("SuitScore", index, level)
            scores[level] = {
                "pve": base + points("PVEMark", index, level),
                "pvp": base + points("PVPMark", index, level),
            }
        effects.append(scores)
    return effects


def suits(excel: Path, strings: dict, previous: dict | None = None, items: list[dict] | None = None) -> dict:
    """The two suits, and the Mark ladder their tiers are worth."""
    formulas = {r["ID"]: r for r in _rows(load_table(excel, FORMULA_TABLE))}
    percent = percent_stats(excel)
    old_suits = {int(row["id"]): row for row in (previous or {}).get("suits", {}).get("suits", [])}
    rows = list(_rows(resolve_text(load_table(excel, SUIT_TABLE), strings)))
    named = [
        {
            "id": r["ID"],
            "name": r["SuitName"],
            "fullName": r["SuitNameAll"],
            "tag": r.get("SuitTag"),
            "pieceCounts": list(r.get("BeSuitNum") or []),
            "effect2": _plain(r.get("SuitDesc1") or ""),
            "effect3": _plain(r.get("SuitDesc2") or ""),
            "props": suit_props(r, formulas, percent, old_suits.get(int(r["ID"]), {}).get("props")),
        }
        for r in rows
    ]
    if items and any("PVEMark" in r or "PVPMark" in r for r in rows):
        from .luac import decrypt_file
        from .tables import _lua_runtime

        runtime = _lua_runtime()
        runtime.execute(decrypt_file(excel.parents[1] / "Gameplay/Formula/ClientFormulaFuncData.luac"))
        for row, suit in zip(rows, named, strict=True):
            if not any(row.get(field) for field in ("SuitScore", "PVEMark", "PVPMark")):
                continue
            levels = sorted({i["gearLevel"] for i in items if i["suitId"] == suit["id"] and i["gearLevel"]})
            suit["modeScores"] = suit_mode_scores(row, levels, formulas, runtime.globals())
    named.sort(key=lambda s: s["id"])

    tiers = []
    seen = set()
    for r in _rows(resolve_text(load_table(excel, SUIT_TIER_TABLE), strings)):
        key = (r.get("Type"), r.get("Level"), r.get("Mark"), r.get("PVEMark"), r.get("PVPMark"))
        if key in seen:
            continue
        seen.add(key)
        tiers.append({
            "type": r.get("Type"),
            "level": r.get("Level"),
            "mark": r.get("Mark"),
            "modeBonus": mode_bonus(r),
            # Type 1 gates on every piece (RequirePromote of them) being at
            # RequireLevel or above — the "whole body +3" bonus; type 2 on the
            # average enhancement percentage across pieces.
            "requiredStage": r.get("RequireLevel") or None,
            "requiredPieces": r.get("RequirePromote") or None,
            "requiredAveragePercent": r.get("RequireAvgPercent"),
            # Sorted: the client keeps these in a Lua hash, whose order differs
            # between runs and would churn the dataset digest for nothing.
            "stats": [[k, v] for k, v in sorted((r.get("SuitProp") or {}).items())],
            "effect": _plain(r.get("SuitAdditionDesc") or ""),
        })
    tiers.sort(key=lambda t: (t["type"] or 0, t["level"] or 0))
    try:
        level_scores = suit_level_scores(excel)
    except (KeyError, RuntimeError):
        level_scores = (previous or {}).get("suits", {}).get("levelScores")
        if not level_scores:
            raise
    return {"suits": named, "tiers": tiers, "levelScores": level_scores}


def _linear(name: str, body: str) -> dict:
    """``return A*($1 -B)`` as ``{perLevel: A, origin: B}``; any other shape raises."""
    match = _LINEAR_FORMULA.match(body.replace("\n", " "))
    if not match:
        raise RuntimeError(f"{name} is not of the shape 'return A*($1 -B)': {body!r}")
    return {"perLevel": float(match.group("slope")), "origin": int(match.group("origin"))}


def percent_stats(excel: Path) -> set[str]:
    """Stat keys the client prints as a percentage.

    A plain key carries its own ``ShowType``; an aggregate such as
    ``AllRaceHurtMulti_N`` (怪物压制) has no row of its own and stands for the
    ``FightPropModeSetData`` members it sets, so it takes theirs when they agree.
    """
    modes = {r["ID"]: r for r in _rows(load_table(excel, PROP_MODE_TABLE))}
    out = {r["PropMode"] for r in modes.values() if r.get("ShowType") == PERCENT_SHOW_TYPE}
    for row in _rows(load_table(excel, PROP_SET_TABLE)):
        members = [modes[i] for i in row.get("PropSet") or [] if i in modes]
        if members and all(m.get("ShowType") == PERCENT_SHOW_TYPE for m in members):
            out.add(row["Prop"])
    return out


def suit_props(row: dict, formulas: dict, percent: set[str], fallback: list[list[dict]] | None = None) -> list[list[dict]]:
    """What each of a suit's piece-count effects grants, as a line in the gear level.

    ``SuitPropN`` maps a stat key to a ``FormulaData`` reference
    (``{IsFFunc: true, Value: 1600175}``, i.e. ``return 20*($1 -49)``) that
    the client calls with the gear level the effect runs at — the same level its
    score formula takes — and substitutes into ``SuitDescN``'s ``{key}``
    placeholders. One list per effect, aligned with ``pieceCounts``. The
    ``_Heal`` variants are the healing form's and match these in this build.
    """
    out = []
    for level in range(1, len(row.get("BeSuitNum") or []) + 1):
        entries = []
        for key, ref in sorted((row.get(f"SuitProp{level}") or {}).items()):
            formula = formulas.get(ref.get("Value")) if isinstance(ref, dict) and ref.get("IsFFunc") else None
            if formula is None:
                raise RuntimeError(f"{SUIT_TABLE} {row['ID']}: SuitProp{level}.{key} is not a formula reference: {ref!r}")
            if formula is None or not formula.get("Formula"):
                if fallback is not None:
                    return fallback
                raise RuntimeError(f"{SUIT_TABLE} {row['ID']}: FormulaData body for SuitProp{level}.{key} is unavailable")
            entries.append({"key": key, **_linear(formula["Name"], formula["Formula"]), "percent": key in percent})
        out.append(entries)
    return out


def suit_level_scores(excel: Path) -> dict:
    """The score a suit effect earns at a gear level, per effect level.

    Read off ``FormulaData`` rather than typed in: the rows are one line each,
    ``return 201*($1 -49)``, and the two numbers are what the page needs. A
    formula of any other shape raises, so a redesign shows up as a failed build
    rather than a page quietly scoring suits by a stale line.
    """
    by_name = {r["Name"]: r["Formula"] for r in _rows(load_table(excel, FORMULA_TABLE))}
    out = {}
    for level, name in SUIT_SCORE_FORMULAS.items():
        body = by_name.get(name)
        if body is None:
            raise RuntimeError(f"{FORMULA_TABLE} has no row named {name}")
        out[str(level)] = _linear(name, body)
    return out


def affixes(excel: Path, strings: dict) -> dict:
    """The reforge affix pool, per slot, per tier, as a Mark ladder.

    A slot's pool is the groups whose ``Type<slot>_<subtype>`` flag is set. Only
    the current gear tier is emitted; every value is the stat a word grants at
    that Mark.
    """
    groups = {}
    for table in GROUP_TABLES:
        for row in _rows(resolve_text(load_table(excel, table), strings)):
            groups[row["ID"]] = row

    per_slot: dict[int, set[int]] = collections.defaultdict(set)
    for gid, group in groups.items():
        for field, on in group.items():
            match = re.match(r"^Type(\d+)_(\d+)$", field)
            if match and on:
                per_slot[int(match.group(1))].add(gid)

    words = _rows(resolve_text(load_table(excel, WORD_TABLE), strings))
    # A shared zero mark can stand for multiple distinct specialist rungs.
    pool: dict = collections.defaultdict(lambda: collections.defaultdict(lambda: collections.defaultdict(dict)))
    stat_keys: dict[str, str] = {}
    for word in words:
        if CURRENT_SET not in (word.get("Set") or []):
            continue
        prop = word.get("FightProp") or {}
        if not isinstance(prop, dict) or len(prop) != 1:
            continue
        (stat, amount), = prop.items()
        if not (isinstance(amount, list) and amount and isinstance(amount[0], (int, float))):
            continue
        for gid in word.get("Groups") or []:
            group = groups.get(gid)
            if group is None:
                continue
            family = group["Des"]
            stat_keys[family] = stat
            for slot, gids in per_slot.items():
                if gid in gids:
                    tier = tier_of(gid)
                    # A contaminated rung lowers its stat and costs Mark. Both read
                    # as positive garbage when the packed reader takes a signed code
                    # for an unsigned one, so a sign slip fails the build here.
                    if tier == "contaminated" and not (word["Mark"] < 0 and amount[0] < 0):
                        raise RuntimeError(f"{WORD_TABLE} {word['ID']}: contaminated rung is not negative")
                    pool[slot][tier][family][word["Mark"], amount[0]] = mode_bonus(word)

    # Each ladder is a LIST of [mark, value, optional bonus], richest first — not a mark-keyed
    # object. `write_json` sorts keys, and sorted stringified numbers put "1000"
    # before "550", which would hand the page a ladder in nonsense order.
    return {
        "statKeyByFamily": dict(sorted(stat_keys.items())),
        "set": CURRENT_SET,
        "bySlot": {
            str(slot): {
                tier: {family: [[m, v, bonus] if bonus else [m, v]
                                for (m, v), bonus in sorted(ladder.items(), reverse=True)]
                       for family, ladder in sorted(fams.items())}
                for tier, fams in sorted(tiers.items())
            }
            for slot, tiers in sorted(pool.items())
        },
    }


def _reuse_icons(items: list[dict], res_out: Path) -> None:
    target = Path(res_out) / "icons"
    if not target.is_dir() or not any(is_nonempty_file(path) for path in target.glob("*.webp")):
        raise FileNotFoundError(f"No existing equipment icons in {target}")
    for item in items:
        icon = item["icon"]
        if icon and not is_nonempty_file(target / f"{icon}.webp"):
            item["iconSource"] = icon
            item["icon"] = ""
            print(f"equipment item {item['id']}: icon {icon} unavailable in {res_out}")


def build(excel: Path, data_out: Path, res_out: Path | None = None) -> dict[str, int]:
    strings = load_strings(excel)
    previous_path = Path(data_out) / OUT_FILE
    try:
        previous = json.loads(previous_path.read_text(encoding="utf-8")) if previous_path.is_file() else None
    except (OSError, ValueError):
        previous = None

    slot_rows = slots(excel, strings)
    type_rows = types(excel, strings)
    types_by_id = {t["id"]: t for t in type_rows}
    profession_rows = professions(excel, strings, type_rows)
    item_rows = items(excel, strings, types_by_id, unwritten_brands(excel, strings))
    if res_out is not None:
        _reuse_icons(item_rows, res_out)
    brand_rows = brands(excel, strings)
    myth_rows = myths(excel, strings)
    for item in item_rows:
        if item["id"] in myth_rows:
            item["myth"] = myth_rows[item["id"]]
    enhance = enhancement(excel, strings)
    suit = suits(excel, strings, previous, item_rows)
    affix = affixes(excel, strings)

    payload = {
        "slots": slot_rows,
        "types": type_rows,
        "professions": profession_rows,
        "items": item_rows,
        "brands": brand_rows,
        "enhancement": enhance,
        "suits": suit,
        "affixes": affix,
    }
    missing = unresolved_ids(payload)
    if missing:
        raise RuntimeError(
            f"{len(missing)} text id(s) had no zh-CN string, e.g. {sorted(missing)[:3]}"
        )

    write_json(Path(data_out) / OUT_FILE, payload)
    counts = {
        "slots": len(slot_rows), "types": len(type_rows), "items": len(item_rows),
        "professions": len(profession_rows),
        "brands": len(brand_rows), "myths": sum(1 for i in item_rows if "myth" in i), "bodies": len(enhance["bodies"]),
        "suits": len(suit["suits"]), "suitTiers": len(suit["tiers"]),
        "affixSlots": len(affix["bySlot"]),
    }
    print(f"equipment: {counts} -> {OUT_FILE}")
    return counts


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--excel", type=Path, default=None)
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--res-out", type=Path, default=None)
    parser.add_argument("--reuse-assets", action="store_true", help="Use existing icons and record unavailable source references without broken image URLs")
    args = parser.parse_args(argv)

    data_out = args.out or require_dir("GMZZ_DATA_OUT")
    res_out = (args.res_out or require_dir("GMZZ_RES_OUT")) if args.reuse_assets else None
    build(args.excel or excel_dir(), data_out, res_out)
    stamp_version(data_out)


if __name__ == "__main__":
    main()

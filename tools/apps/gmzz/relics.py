"""Emit the 封印物 side of the 非凡评分 calculator into ``data-gmzz``.

Run from ``tools/``::

    uv run python -m gmzz.relics

The rating panel's 封印物 group is three of its fourteen items, and each has its
own table:

===================  =========================  ==================================
panel item           source                     shape
===================  =========================  ==================================
封印物装配            ``SealedPromoteData``      grade ladder, ``Mark`` 500/2500/4500/6500
非凡共鸣              ``SealedInfoAttrData``     ``[season][group][affixCount]`` -> ``Mark``
封印物词条            ``XtraMatRandomWordData``  per-affix ``Mark``
===================  =========================  ==================================

**This group's score is fully derivable, unlike the rest of the rating.** It is
still a server property — ``alias.xml``'s ``XTRA_MAT_PROP_INFO`` declares
``mark ... Flags="OWN_CLIENT"`` — but the arithmetic is entirely in the tables,
and it reproduces the game to the digit. For one 攻击物质 the client shows
``评分 1269`` over 攻击 +156 / 破防 +98 / 暴击 +116, and:

- ``Mark = round(statValue * XMatPropWorthData[season][prop].Value)``. The rates
  are per stat (攻击 2.62, 破防 4.15, 暴击 3.83) and are what make Mark a single
  currency across stats.
- The **displayed** stat is ``floor(tableValue * k2)`` and the **item score** is
  ``floor(k2 * sum(Mark))``, where ``k2 = 0.1 + 0.02 * knowledgeLevel`` from
  ``SealedKnowledgeLevelData``. At level 11 (``k2 = 0.32``):
  ``floor(0.32 * (1284 + 1284 + 1400)) = floor(1269.76) = 1269``.

Note the **order**: sum the Marks, then floor once. Flooring each affix and then
summing gives 1268 or 1270. That is emitted as ``scoreRule`` so the page cannot
quietly reimplement it the other way round.

Three naming traps, each of which cost time:

- **Lower grade is better.** ``SealWorstGrade: 3``, ``SealBestGrade: 1``, and
  rows exist down to grade 0. An artifact starts at ``InitialGrade: 3`` and is
  promoted *downward*, so the ladder is emitted with an explicit ``mark`` per
  grade rather than by position.
- **公证书 is an artifact name, not a category.** 攻击封印物 / 防御封印物 /
  特化封印物 are the three *slot* headers, and they correspond to
  ``SealedInfoData.GroupId`` 1 / 2 / 3. The name in the screenshot's attack slot
  happened to be 公证书 (id 2085029).
- **A material's name is computed, not stored.** ``XtraMatNameRuleData`` is an
  ordered rule list (``HasWordType(4,1)``, ``SameWordTypeCount(2,4)``,
  ``Quality(5)``, ``LowQuality()``) evaluated against the roll, so 攻击物质 is
  merely the quality-5 fallback. The rules ship as-is; this pipeline does not
  evaluate them, because doing so needs the roll a player actually has.

Every stat key ships with its Chinese name (``statNames``, from
``FightPropModeData``/``FightPropModeSetData``), and the rare words (pool tags 3
and 4) carry their own name, effect line and skill-level bonus. Those names are
written ``<愚者>`` in the tables — angle brackets that ``_plain`` would strip as
markup, which is why every group name used to come out empty.

Two gaps kept rather than papered over:

- The module keys ``Relics_Basic`` / ``Relics_Main`` / ``Relics_Word`` appear in
  no table and no string. The mapping in the table above is inferred from the
  three ``Mark`` columns' semantics plus the panel labels; it is not backed by a
  join row.
- ``MaxHp_N`` and ``BeSkilledDivi_N``/``SkillMulti_N`` do not obey
  ``Mark = value * worth`` (observed 0.3853 against a worth of 0.32, and 152800
  against 48078.81). Each has a single word row, so a stale worth cannot be told
  from a special case. They are emitted with the worth as shipped.
"""

from __future__ import annotations

import argparse
import collections
import json
import re
from pathlib import Path

from .common import write_json
from .env import excel_dir, require_dir
from .score import mode_bonus
from .tables import load_strings, load_table, resolve_text, unresolved_ids
from .version import stamp_version

OUT_FILE = "relics/relics.json"

SEALED_TABLE = "SealedInfoData"
ITEM_TABLE = "ItemNewData"
PROMOTE_TABLE = "SealedPromoteData"
RISK_TABLE = "SealedRisk"
RESONANCE_TABLE = "SealedInfoAttrData"
KNOWLEDGE_TABLE = "SealedKnowledgeLevelData"
EXTRA_SLOT_TABLE = "SealedExtraSlotData"
CONST_TABLE = "RelicsConstData"
MAT_TABLE = "XtraMatInfoData"
MAT_TC_TABLE = "XtraMatTCData"
MAT_WORD_TABLE = "XtraMatRandomWordData"
MAT_GROUP_TABLE = "XtraMatRandomGroupData"
MAT_NAME_TABLE = "XtraMatNameRuleData"
WORTH_TABLE = "XMatPropWorthData"
PROP_MODE_TABLE = "FightPropModeData"
PROP_SET_TABLE = "FightPropModeSetData"

#: `GroupId` on an artifact, and the slot header it sits under.
GROUP_NAMES = {1: "攻击", 2: "防御", 3: "特化"}

#: Sum the Marks, then floor once. Flooring per affix first is off by one.
SCORE_RULE = "floor(k2 * sum(affixMark))"

_TAG = re.compile(r"<[^>]+>")
#: A rare affix's name is wrapped in angle brackets (``<愚者>``), which
#: ``_plain`` would strip as client markup and leave empty.
_BRACKETED = re.compile(r"^<([^<>/=]+)>$")
#: ``HasWordType(4, 1)=true`` -> ("HasWordType", [4, 1], True).
_NAME_RULE = re.compile(r"^\s*(\w+)\(([^)]*)\)\s*=\s*(true|false)\s*$")


def _rows(payload) -> list:
    return list(payload.values()) if isinstance(payload, dict) else list(payload)


def _plain(text) -> str:
    return _TAG.sub("", text or "").strip() if isinstance(text, str) else ""


def _name(text) -> str:
    """A rare affix name: ``<愚者>`` -> ``愚者``; anything else as ``_plain``."""
    if not isinstance(text, str):
        return ""
    match = _BRACKETED.match(text.strip())
    return match.group(1).strip() if match else _plain(text)


def artifacts(excel: Path, strings: dict) -> list[dict]:
    """The 18 封印物, with their group, starting grade and risk band."""
    # An artifact has no quality of its own; the client shows it through the
    # `ItemNewData` row `DisplayItemID` names, and that row's `quality` picks
    # the rarity plate behind the icon (4, purple, for every one shipped).
    items = load_table(excel, ITEM_TABLE)
    out = []
    for row in _rows(resolve_text(load_table(excel, SEALED_TABLE), strings)):
        group = row.get("GroupId")
        shown = items.get(str(row.get("DisplayItemID"))) or {}
        out.append({
            "id": row["ID"],
            "name": row["Name"],
            "groupId": group,
            "groupName": GROUP_NAMES.get(group),
            # `Tag` is the usage bucket: 1 副本, 2 竞技, 3 通用.
            "tag": row.get("Tag"),
            "initialGrade": row.get("InitialGrade"),
            "quality": shown.get("quality"),
            "icon": row.get("Icon"),
            "description": _plain(row.get("ItemDes")),
            "seasons": list(row.get("SeasonIdList") or []),
        })
    out.sort(key=lambda a: (a["groupId"] or 0, a["id"]))
    return out


def promotion(excel: Path, strings: dict) -> dict:
    """The grade ladder — the 封印物装配 score.

    Uniform across artifacts in every row sampled, so it is emitted once as a
    grade -> mark ladder plus the per-artifact rows it was derived from, and the
    build fails if an artifact ever disagrees.
    """
    by_grade: dict[int, set[tuple]] = collections.defaultdict(set)
    tiers: dict[int, set[int]] = collections.defaultdict(set)
    caps: dict[int, set[str]] = collections.defaultdict(set)
    # Nested: artifact id -> grade -> row.
    for per_artifact in _rows(resolve_text(load_table(excel, PROMOTE_TABLE), strings)):
        for row in _rows(per_artifact):
            grade = row.get("Grade")
            if grade is None:
                continue
            by_grade[grade].add((row.get("Mark"), row.get("PVEMark"), row.get("PVPMark")))
            # `AttributeImproveType` is the resonance group the grade reads from,
            # as group id × 100 + tier: 101 / 102 / 103 for an attack artifact at
            # grade 3 / 2 / 1-or-0. Only the tier digit is kept, because the group
            # half is the artifact's own and the ladder is one for all artifacts.
            # The client picks the 非凡共鸣 row by this field
            # (`getSealedMainPropConfig`), so it is the join and the digit order
            # is NOT the grade order — the best grades map to the highest tier.
            kind = row.get("AttributeImproveType")
            if isinstance(kind, int) and kind > 0:
                tiers[grade].add(kind % 100)
            title = _plain(row.get("AttributeImproveTitle"))
            if title:
                caps[grade].add(title)

    ladder = []
    for grade in sorted(by_grade, reverse=True):
        marks = by_grade[grade]
        if len(marks) != 1:
            raise RuntimeError(
                f"{PROMOTE_TABLE} grade {grade} has several Mark values {marks} — "
                f"the ladder is per-artifact after all, emit it that way"
            )
        if len(tiers[grade]) != 1:
            raise RuntimeError(
                f"{PROMOTE_TABLE} grade {grade} reads resonance tier {sorted(tiers[grade])} — "
                f"expected exactly one AttributeImproveType tier per grade"
            )
        mark, pve, pvp = marks.pop()
        ladder.append({
            "grade": grade,
            "mark": mark,
            "modeBonus": mode_bonus({"PVEMark": pve, "PVPMark": pvp}),
            "resonanceTier": tiers[grade].pop(),
            "note": sorted(caps[grade])[0] if caps[grade] else "",
        })
    # Lower grade is better; say so in the data rather than only in the docs.
    return {"ladder": ladder, "bestGrade": min(by_grade), "worstGrade": max(by_grade)}


def risks(excel: Path, strings: dict, fallback: list[dict] | None = None) -> list[dict]:
    out = []
    try:
        rows = _rows(resolve_text(load_table(excel, RISK_TABLE), strings))
    except FileNotFoundError:
        if fallback is not None:
            return fallback
        raise
    for row in rows:
        risk = {"id": row.get("RiskID")}
        # Some live risk rows retain references whose strings the client removed.
        # Preserve the missing references, not stale prose or unresolved markers.
        for source, field in (("RiskLevel", "level"), ("RiskDescription", "description")):
            value = row.get(source)
            missing = unresolved_ids(value)
            if missing:
                risk[field] = None
                risk[f"{field}TextId"] = next(iter(missing))
                print(f"{RISK_TABLE} risk {risk['id']}: {source} text {risk[f'{field}TextId']} unavailable")
            else:
                risk[field] = value if field == "level" else _plain(value)
        risk["name"] = _plain(risk["level"]) or _plain(risk["description"]) or None
        out.append(risk)
    return sorted(out, key=lambda r: r["id"] or 0)


def resonance(excel: Path, strings: dict) -> dict:
    """非凡共鸣 — score by (season, group tier, affix count).

    ``Group`` is ``SealedPromoteData.AttributeImproveType``, i.e. group id and
    grade tier concatenated (101/102/103 = attack at tier 1/2/3). ``Level`` is
    the number of effective affixes, and the ladder plateaus once a grade's cap
    is reached — a 3级 artifact stops paying past 4 affixes.
    """
    out: dict[str, dict[str, list]] = collections.defaultdict(lambda: collections.defaultdict(list))
    # Nested: season -> group -> list of per-affix-count rows.
    for per_season in _rows(resolve_text(load_table(excel, RESONANCE_TABLE), strings)):
        for ladder in _rows(per_season):
            for row in _rows(ladder) if not isinstance(ladder, dict) else [ladder]:
                season = row.get("SeasonID")
                group = row.get("Group")
                if season is None or group is None:
                    continue
                out[str(season)][str(group)].append({
                    "affixCount": row.get("Level"),
                    "mark": row.get("Mark"),
                    "modeBonus": mode_bonus(row),
                    # Sorted: a Lua hash's order differs between runs and would
                    # churn the dataset digest for nothing.
                    "stats": [[k, v[0] if isinstance(v, list) else v]
                              for k, v in sorted((row.get("FightProp") or {}).items())],
                })
    for season in out.values():
        for ladder in season.values():
            ladder.sort(key=lambda r: r["affixCount"] or 0)
    return {k: dict(v) for k, v in sorted(out.items())}


def knowledge(excel: Path, strings: dict) -> dict:
    """非凡知识 levels -> the ``k2`` coefficient every relic number scales by."""
    out: dict[str, list] = collections.defaultdict(list)
    # Nested: season -> level -> row.
    for per_season in _rows(resolve_text(load_table(excel, KNOWLEDGE_TABLE), strings)):
        for row in _rows(per_season):
            season = row.get("SeasonID")
            if season is None:
                continue
            out[str(season)].append({
                "level": row.get("Level"),
                "k1": row.get("k1"),
                "k2": row.get("k2"),
                "roleLevelRequired": row.get("RoleLevelConditions"),
            })
    for ladder in out.values():
        ladder.sort(key=lambda r: r["level"] or 0)
    return dict(sorted(out.items()))


def worths(excel: Path, strings: dict) -> dict:
    """Stat -> Mark per point, per season. The exchange rate behind every Mark."""
    raw = load_table(excel, WORTH_TABLE)
    out: dict[str, dict[str, float]] = collections.defaultdict(dict)
    for season_row in _rows(raw):
        if not isinstance(season_row, dict):
            continue
        for entry in season_row.values():
            if not isinstance(entry, dict) or "Prop" not in entry:
                continue
            out[str(entry.get("SeasonID"))][entry["Prop"]] = entry.get("Value")
    return {k: dict(sorted(v.items())) for k, v in sorted(out.items())}


def materials(excel: Path, strings: dict) -> dict:
    """非凡物质 items, their affix-count distribution, and the affix pool."""
    tc = {r["TC"]: r for r in _rows(resolve_text(load_table(excel, MAT_TC_TABLE), strings))}

    items = []
    for row in _rows(resolve_text(load_table(excel, MAT_TABLE), strings)):
        bucket = tc.get(row.get("TC")) or {}
        items.append({
            "id": row["ID"],
            "name": row["Name"],
            # 1 fills 攻击/特化 artifacts, 2 fills 防御/特化.
            "type": row.get("Type"),
            "tc": row.get("TC"),
            "quality": row.get("quality"),
            "icon": row.get("icon"),
            "description": _plain(row.get("itemDes")),
            # Percentage chance of rolling exactly N affixes; each row sums to 100.
            "affixCountWeights": [bucket.get(f"Entry_{n}", 0) for n in range(1, 7)],
            # Selects the affix pool; NOT always equal to `tc`.
            "poolSet": bucket.get("Set"),
        })
    items.sort(key=lambda i: i["id"])

    groups = {
        r["ID"]: {
            "id": r["ID"],
            "name": _name(r.get("GroupNmae")),
            "types": list(r.get("GroupType") or []),
            "rarity": r.get("Rarity"),
            "maxRepeat": r.get("MaxRepeatTimes"),
            "effect": _plain(r.get("EntryDescription")),
        }
        for r in _rows(resolve_text(load_table(excel, MAT_GROUP_TABLE), strings))
    }

    # pool set -> tag -> [{mark, stat, value}], the ladder a roll draws from
    pool: dict[str, dict[str, list]] = collections.defaultdict(lambda: collections.defaultdict(list))
    for row in _rows(resolve_text(load_table(excel, MAT_WORD_TABLE), strings)):
        prop = row.get("FightProp") or {}
        if not isinstance(prop, dict) or len(prop) != 1:
            continue
        (stat, amount), = prop.items()
        # `[[0, 490], "k2"]` — the value, and the coefficient it scales by.
        # The 愚者 rows read `[[0, 0.05]]` with no coefficient: a flat 5%.
        value = None
        scaled = isinstance(amount, list) and len(amount) > 1 and amount[1] == "k2"
        if isinstance(amount, list) and amount and isinstance(amount[0], list) and len(amount[0]) == 2:
            value = amount[0][1]
        elif isinstance(amount, list) and amount and isinstance(amount[0], (int, float)):
            value = amount[0]
        if value is None:
            continue
        tags = row.get("Tag") or []
        tag = tags[0] if tags else 0
        entry = {
            "id": row["ID"],
            "mark": row["Mark"],
            "modeBonus": mode_bonus(row),
            "stat": stat,
            "value": value,
            "scaled": scaled,
            "tag": tag,
            "saturation": row.get("Saturation"),
        }
        # Tags 3 and 4 are the rare words: one fixed rung each, with a name of
        # their own and an effect line whose `%s` is the displayed value.
        special = _name(row.get("SPEffectName"))
        if special:
            entry["name"] = special
            entry["effect"] = _plain(row.get("SPEffectText"))
            entry["skillLevelPlus"] = (row.get("equalProp") or {}).get("SkillLvPlus_N", 0)
            entry["rarest"] = bool(row.get("IsRarest"))
        for group_id in row.get("Groups") or []:
            for pool_set in row.get("Set") or []:
                pool[str(pool_set)][str(tag)].append({**entry, "groupId": group_id})
    for sets in pool.values():
        for ladder in sets.values():
            ladder.sort(key=lambda r: (r["stat"], -(r["mark"] or 0)))

    return {
        "items": items,
        "groups": dict(sorted(groups.items())),
        "nameRules": name_rules(excel, strings),
        "affixPool": {k: dict(v) for k, v in sorted(pool.items())},
    }


def name_rules(excel: Path, strings: dict) -> list[dict]:
    """How a material's name follows from its roll, in the order the client tries them.

    ``XtraMatNameRuleData`` is an ordered list per material type; the first
    rule that holds names the material. ``HasWordType(t, n)`` and
    ``SameWordTypeCount(t, n)`` count words of ``Type`` t (1 凡, 2 珍, 3 稀,
    4 异), ``Quality(q)`` and ``LowQuality()`` read the item's own quality. The
    rules ship parsed rather than evaluated: the roll is the player's.
    """
    out = []
    for row in _rows(resolve_text(load_table(excel, MAT_NAME_TABLE), strings)):
        match = _NAME_RULE.match(row.get("AppearRule") or "")
        if not match:
            raise RuntimeError(f"{MAT_NAME_TABLE} {row.get('ID')}: unparsed rule {row.get('AppearRule')!r}")
        fn, raw, expect = match.groups()
        args = [int(a) for a in raw.split(",") if a.strip()]
        out.append({
            "id": row["ID"], "type": row.get("Type"), "name": _plain(row.get("Name")),
            "rule": fn, "args": args, "expect": expect == "true",
        })
    return sorted(out, key=lambda r: r["id"])


def stat_names(excel: Path, strings: dict, keys: set[str]) -> dict:
    """Stat key -> its Chinese display name and format.

    ``FightPropModeData`` names a single mode (``Con_N`` 体质), and
    ``FightPropModeSetData`` an aggregate one (``Atk_N`` 攻击 covers the four
    physical and magic min/max modes). ``ShowType`` 1 is a percentage — it, not
    the ``_N`` suffix, decides that, which is why 伤害加深 ``SkillMulti_N`` reads
    5% rather than 0.05. A key named by neither stops the build: an English key
    on the page is the defect this exists to prevent.
    """
    modes = {r["PropMode"]: r for r in _rows(resolve_text(load_table(excel, PROP_MODE_TABLE), strings))
             if isinstance(r, dict) and "PropMode" in r}
    sets = {r["Prop"]: r for r in _rows(resolve_text(load_table(excel, PROP_SET_TABLE), strings))
            if isinstance(r, dict) and "Prop" in r}
    out = {}
    for key in sorted(keys):
        if key in sets:
            members = [modes[m] for m in sets[key].get("PropNameSet") or [] if m in modes]
            show = {m.get("ShowType") for m in members}
            if len(show) != 1:
                raise RuntimeError(f"{PROP_SET_TABLE} {key}: members disagree on ShowType {sorted(show)}")
            name, show_type = _plain(sets[key].get("Discription")), show.pop()
        elif key in modes:
            name, show_type = _plain(modes[key].get("PropName")), modes[key].get("ShowType")
        else:
            raise RuntimeError(f"stat {key} has no display name in {PROP_MODE_TABLE} or {PROP_SET_TABLE}")
        out[key] = {"name": name, "format": "percent" if show_type == 1 else "number"}
    return out


def _stat_keys(payload: dict) -> set[str]:
    keys = {a["stat"] for tags in payload["materials"]["affixPool"].values()
            for ladder in tags.values() for a in ladder}
    keys |= {stat for season in payload["resonance"].values() for ladder in season.values()
             for rung in ladder for stat, _ in rung["stats"]}
    return keys


def constants(excel: Path, strings: dict) -> dict:
    """The handful of ``RelicsConstData`` values the page needs."""
    flat = resolve_text(load_table(excel, CONST_TABLE), strings)
    if not isinstance(flat, dict):
        raise RuntimeError(f"{CONST_TABLE} is a {type(flat).__name__}, expected a flat dict of constants")
    wanted = (
        "XMatMinWordNum", "XMatMaxWordNum", "SealWorstGrade", "SealBestGrade",
        "EffectedMaxXMatPropNum", "MainAttributeTipsEntryNumber",
        "SealEffectBestGradeAtLocalServer", "SealEffectBestGradeAtCrossServer",
    )
    return {k: flat[k] for k in wanted if k in flat}


def build(excel: Path, data_out: Path) -> dict[str, int]:
    strings = load_strings(excel)
    previous_path = Path(data_out) / OUT_FILE
    try:
        previous = json.loads(previous_path.read_text(encoding="utf-8")) if previous_path.is_file() else None
    except (OSError, ValueError):
        previous = None

    payload = {
        "artifacts": artifacts(excel, strings),
        "promotion": promotion(excel, strings),
        "risks": risks(excel, strings, (previous or {}).get("risks")),
        "resonance": resonance(excel, strings),
        "knowledge": knowledge(excel, strings),
        "worths": worths(excel, strings),
        "materials": materials(excel, strings),
        "constants": constants(excel, strings),
        "groupNames": {str(k): v for k, v in GROUP_NAMES.items()},
        # Emitted so the page cannot reimplement the rounding the other way.
        "scoreRule": SCORE_RULE,
    }
    payload["statNames"] = stat_names(excel, strings, _stat_keys(payload))
    missing = unresolved_ids(payload)
    if missing:
        raise RuntimeError(f"{len(missing)} text id(s) unresolved, e.g. {sorted(missing)[:3]}")

    write_json(Path(data_out) / OUT_FILE, payload)
    counts = {
        "artifacts": len(payload["artifacts"]),
        "gradeLadder": len(payload["promotion"]["ladder"]),
        "risks": len(payload["risks"]),
        "resonanceSeasons": len(payload["resonance"]),
        "knowledgeSeasons": len(payload["knowledge"]),
        "worthSeasons": len(payload["worths"]),
        "materials": len(payload["materials"]["items"]),
        "affixPools": len(payload["materials"]["affixPool"]),
    }
    print(f"relics: {counts} -> {OUT_FILE}")
    return counts


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--excel", type=Path, default=None)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)

    data_out = args.out or require_dir("GMZZ_DATA_OUT")
    build(args.excel or excel_dir(), data_out)
    stamp_version(data_out)


if __name__ == "__main__":
    main()

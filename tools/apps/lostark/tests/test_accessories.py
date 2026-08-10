"""Contract tests for accessory offers, stat ranges and affix names.

Expected values were read out of EFTable_Item, EFTable_ItemAccessoryUpgrade and
EFTable_ItemGradeOptionRandom on 2026-08-11. The fixed point is the 1680 ancient
necklace 相迎终结项链, whose main stat is 17857 +/- 2679 at the top upgrade step.
"""

import json

import pytest

from lostark.accessories import SLOTS, extract, icon_slug, localization_keys
from lostark.battlepoint import DPS, extract as extract_battlepoint
from lostark.db import Tables
from lostark.env import optional_dir
from lostark.locales import LOCALES, resolve

TABLES = optional_dir("LOSTARK_TABLES")

pytestmark = pytest.mark.skipif(
    TABLES is None or not TABLES.exists(), reason="LOSTARK_TABLES not set"
)

TOP_ITEM_LEVEL = 1680
NECKLACE_1680 = "213400210"


@pytest.fixture(scope="module")
def tables():
    return Tables(TABLES)


@pytest.fixture(scope="module")
def data(tables):
    return extract(tables)


def test_every_offer_has_both_stat_ranges(data):
    """A range is what makes quality invertible; an offer without one is unusable."""
    assert data["items"]
    for item in data["items"]:
        for key in ("mainStat", "con"):
            assert item[key]["value"] > 0, f"{item['id']} has no {key} value"
            assert item[key]["deviation"] > 0, f"{item['id']} has no {key} deviation"


def test_no_accessory_is_dropped_for_want_of_stats(data):
    """All 169 equippable rows reach the upgrade tables; a regression here means
    the join broke rather than that the client changed."""
    assert data["unstatted"] == []


def test_the_1680_necklace_reads_its_top_upgrade_step(data):
    """The worked example. Step 0 of this family is 15357, so reading 17857 is
    also the assertion that the top step was taken, not the first."""
    item = next(i for i in data["items"] if i["id"] == NECKLACE_1680)
    assert item["slot"] == "necklace"
    assert item["itemLevel"] == TOP_ITEM_LEVEL
    assert item["mainStat"] == {"value": 17857, "deviation": 2679}
    assert item["con"] == {"value": 4103, "deviation": 349}
    # 11-15 Ark Passive points, which is what an ancient accessory grants in game.
    assert item["arkPassive"] == {"value": 13, "deviation": 2}


def test_each_slot_offers_a_handful_per_item_level(data):
    """The client ships a dozen rows per slot per level -- binding and acquisition
    variants of two series. They must collapse, or the selector is unreadable."""
    seen: dict[tuple[int, str], int] = {}
    for item in data["items"]:
        key = (item["itemLevel"], item["slot"])
        seen[key] = seen.get(key, 0) + 1
    assert seen, "no accessories extracted"
    for key, count in seen.items():
        assert count <= 3, f"{key} still offers {count} entries"
    assert seen[(TOP_ITEM_LEVEL, "necklace")] == 2


def test_offers_are_unique_by_name_within_a_slot_and_level(data):
    """Two options reading identically is the failure this dedupe exists to stop."""
    seen = set()
    for item in data["items"]:
        key = (item["itemLevel"], item["slot"], item["name_key"])
        assert key not in seen, f"duplicate offer: {key}"
        seen.add(key)


def test_every_slot_is_represented(data):
    assert {item["slot"] for item in data["items"]} == set(SLOTS.values())


def test_affix_names_cover_every_scored_damage_line(tables, data):
    """The whole point of the join: BattlePoint Type 17 keys a damage dealer's
    accessory amps by effect id, and each must resolve to display text."""
    scored = extract_battlepoint(tables)[DPS]["accessory_line_values"]
    assert scored
    missing = [line for line in scored if line not in data["lines"]]
    assert missing == [], f"{len(missing)} scored affix ids have no name: {missing[:5]}"


def test_localization_keys_all_resolve(tables, data):
    """A blank label would put a raw key on a card, so names are checked rather
    than skipped -- the same rule gear names follow."""
    names = resolve(tables, localization_keys(data), missing="skip")
    assert set(names) == set(LOCALES)
    for locale, table in names.items():
        blank = [k for k in localization_keys(data) if not (table.get(k) or "").strip()]
        assert blank == [], f"{locale}: {len(blank)} blank, e.g. {blank[:5]}"


def test_icon_slug_is_shared_by_a_series_not_unique_per_item():
    assert icon_slug("Acc", 214) == "acc_214"


def test_payload_is_json_serialisable(data):
    json.dumps(data, ensure_ascii=False)

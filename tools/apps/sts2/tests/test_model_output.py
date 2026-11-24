import json

import pytest

from sts2.common import models_by_group
from sts2.encyclopedia import X_COST, _filters, add_card_unlocks, build_cards


def test_mined_json_tolerates_only_the_known_sentry_preamble(tmp_path):
    path = tmp_path / "models.json"
    content = json.dumps({"groups": {"Cards": {"models": [{"type": "Abrasive"}]}}})
    path.write_text(f"SentryGodotInitializer: Sentry GDExtension not loaded\n{content}", encoding="utf-8")
    assert models_by_group(tmp_path, "Cards") == [{"type": "Abrasive"}]
    path.write_text(f"unexpected log line\n{content}", encoding="utf-8")
    with pytest.raises(json.JSONDecodeError):
        models_by_group(tmp_path, "Cards")


def test_library_facets_separate_x_cost_and_omit_hidden_records(tmp_path):
    def model(name: str, cost: int, *, costs_x=False, hidden=False):
        return {
            "Id": {"Entry": name}, "CanonicalEnergyCost": cost, "EnergyCost": {"CostsX": costs_x},
            "Type": "Attack", "Rarity": "Common", "ShouldShowInCardLibrary": not hidden,
            "DynamicVars": [],
        }

    models = [model("FREE", 0), model("X", 0, costs_x=True), model("HIDDEN", 9, hidden=True)]
    (tmp_path / "models.json").write_text(json.dumps({"groups": {"Cards": {"models": models}}}), encoding="utf-8")
    cards = build_cards(tmp_path, {})
    assert cards[-1]["costsX"] is True
    assert _filters(cards)["costs"] == [0, X_COST]


def test_unlocks_distinguish_card_rewards_character_unlocks_and_special_pools(tmp_path):
    (tmp_path / "meta.json").write_text(json.dumps({"game": {"version": "v1", "commit": "abc"}}), encoding="utf-8")
    unlocks = {"gameVersion": "v1", "gameCommit": "abc", "epochs": {
        "COLORLESS1_EPOCH": {"cards": ["AUTOMATION"], "score": 200},
        "IRONCLAD2_EPOCH": {"cards": ["MOLTEN_FIST"], "score": None},
    }}
    path = tmp_path / "card-unlocks.json"
    path.write_text(json.dumps(unlocks), encoding="utf-8")
    cards = [
        {"id": "AUTOMATION", "pool": "colorless"}, {"id": "MOLTEN_FIST", "pool": "ironclad"},
        {"id": "ACROBATICS", "pool": "silent"}, {"id": "BASH", "pool": "ironclad"},
        {"id": "ABUNDANCE", "pool": "event"}, {"id": "UNCLASSIFIED"},
    ]
    add_card_unlocks(tmp_path, cards)
    assert cards[0]["unlock"] == {"kind": "timeline", "epoch": {"id": "COLORLESS1_EPOCH", "score": 200}}
    assert cards[1]["unlock"] == {"kind": "timeline", "epoch": {"id": "IRONCLAD2_EPOCH"}}
    assert cards[2]["unlock"] == {"kind": "character", "epoch": {"id": "SILENT1_EPOCH"}}
    assert cards[3]["unlock"] == {"kind": "default"}
    assert cards[4]["unlock"] == {"kind": "event"}
    assert "unlock" not in cards[5]

    path.write_text(json.dumps({**unlocks, "gameCommit": "different"}), encoding="utf-8")
    with pytest.raises(ValueError, match="do not match"):
        add_card_unlocks(tmp_path, cards)

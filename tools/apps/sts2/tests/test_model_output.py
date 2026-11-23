import json

import pytest

from sts2.common import models_by_group
from sts2.encyclopedia import X_COST, _filters, build_cards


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

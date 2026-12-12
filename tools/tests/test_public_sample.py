"""Exercise the real export joins on a tiny, self-contained public sample."""

import pytest

from sts2.common import read_json, write_json
from sts2.encyclopedia import emit_icons, emit_locales
from sts2.version import stamp_version


def check_sample(cards, data, resources):
    ids = [card.get("id") for card in cards]
    if not all(ids) or len(set(ids)) != len(ids):
        raise ValueError("missing or duplicate card ID")
    for tag in ("zh-CN", "en-US"):
        labels = read_json(data / "locales" / tag / "cards.json")
        if set(labels) != set(ids) or not all(row["name"].strip() for row in labels.values()):
            raise ValueError(f"locale mismatch: {tag}")
    for card in cards:
        if not (resources / "icons" / (card["icon"] + ".webp")).is_file():
            raise ValueError("missing portrait")


@pytest.fixture
def sample(tmp_path, monkeypatch):
    raw, data, resources = (tmp_path / name for name in ("raw", "data", "resources"))
    monkeypatch.setenv("STS2_RAW", str(raw))
    cards = [{"id": "SAMPLE", "icon": "card_sample"}]
    for folder, title in (("eng", "Sample"), ("zhs", "Sample ZH")):
        write_json(raw / "res/localization" / folder / "cards.json", {"SAMPLE.title": title})
    art = raw / "res/images/packed/card_portraits/demo/sample.webp"
    art.parent.mkdir(parents=True)
    art.write_bytes(b"synthetic copy fixture")
    assert emit_icons(raw, resources, cards, []) == 1
    assert emit_locales(raw, data, {"SAMPLE"}, set()) == 2
    return cards, data, resources


def test_public_export_and_stable_stamp(sample):
    cards, data, resources = sample
    check_sample(cards, data, resources)
    assert read_json(data / "locales/zh-CN/cards.json")["SAMPLE"]["name"] == "Sample ZH"
    version = stamp_version(data)
    assert version and stamp_version(data) == version
    write_json(data / "locales/en-US/cards.json", {"SAMPLE": {"name": "Updated"}})
    assert stamp_version(data) != version


def test_reject_missing_id(sample):
    cards, data, resources = sample
    del cards[0]["id"]
    with pytest.raises(ValueError, match="missing or duplicate"):
        check_sample(cards, data, resources)


def test_reject_mismatched_translation(sample):
    cards, data, resources = sample
    write_json(data / "locales/en-US/cards.json", {"OTHER": {"name": "Sample"}})
    with pytest.raises(ValueError, match="locale mismatch: en-US"):
        check_sample(cards, data, resources)


def test_reject_missing_resource(sample):
    cards, data, resources = sample
    cards[0]["icon"] = "missing"
    with pytest.raises(ValueError, match="missing portrait"):
        check_sample(cards, data, resources)

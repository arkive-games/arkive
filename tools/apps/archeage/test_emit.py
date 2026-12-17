"""Focused checks for localization, recipe joins and sector transforms."""
import csv
import json

from archeage.emit import (
    LOCALES, coordinate_fields, emit_catalogs, gathering_position, merge_translation,
    npc_roster, public_record, record_id, scalar, text_fields,
)


def test_gathering_positions_restore_one_based_sector_offset():
    point = {"x": -913179.75, "y": -1172613.88, "z": -54714.95}
    result = gathering_position(point, {"x": 42, "y": 235}, 5100)
    assert result == {"x": -704079.75, "y": 20786.12000000011, "z": -54714.95}
    assert point["x"] == -913179.75


def test_untranslated_source_does_not_replace_english_fallback():
    source = {"name": "source name", "desc": "source description"}
    english = {"name": "English name", "desc": "English description"}
    translated = {"name": "source name", "desc": "Translated description"}
    assert merge_translation(english, translated, source, "pt-BR") == {
        "name": "English name", "desc": "Translated description",
    }
    assert merge_translation(english, source, source, "ko-KR") == source


def test_csv_structured_fields_and_test_filter():
    assert scalar('"min":{"x":-10},"max":{"x":20}') == {"min": {"x": -10}, "max": {"x": 20}}
    assert scalar("-45199.38") == -45199.38
    assert scalar("1:2,3:4") == "1:2,3:4"
    assert record_id({"craftId": "60190101"}, 0) == "60190101"
    assert record_id({"conditionId": "1", "type": '"min":5,"max":99999'}, 0) == "1"
    assert text_fields({"TXT_ITEM_0000000123_NAME": "Axe"}, "Item", "123") == {"name": "Axe"}
    assert public_record("Axe")
    assert not public_record("[Test] Axe")
    assert not public_record("PC : internal action")
    assert not public_record("DO NOT TRANSLATE")
    assert not public_record("\ud14c\uc2a4\ud2b8")


def test_recipe_uses_localized_output_and_real_icon(tmp_path):
    cms = tmp_path / "raw/Design/CMS"
    def write_csv(path, rows):
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
    write_csv(cms / "Icon.csv", [{"id": "50", "icon": "/Game/UI/Icon/Axe.Axe"}])
    write_csv(cms / "Item.csv", [{"id": "123", "FK_iconId": "50"}])
    write_csv(cms / "ItemCraft.csv", [{"craftId": "901", "FK_item": "123", "materialId01": "123", "materialCnt01": "2"}])
    for locale, culture in LOCALES.items():
        for name in ("L10N", "L10NUIText", "L10NEnumName"):
            write_csv(cms / culture / f"{name}.csv", [{"key": "TXT_ITEM_0000000123_NAME", "sourceString": locale + " Axe"}])
    write_csv(cms / "DrawBox.csv", [{"drawBoxId": "10", "itemId": "123"}, {"drawBoxId": "10", "itemId": "456"}])
    out = tmp_path / "data"
    emit_catalogs(tmp_path / "raw", out, tmp_path / "res")
    recipe = json.loads((out / "wiki/ItemCraft.json").read_text())
    groups = json.loads((out / "wiki/DrawBox.json").read_text())
    assert len(groups) == 1
    assert groups[0]["id"] == "10"
    assert [row["itemId"] for row in groups[0]["fields"]["entries"]] == [123, 456]
    assert recipe[0]["id"] == "901"
    assert recipe[0]["public"] is True
    assert recipe[0]["icon"] == "UI/Icon/Axe"
    for locale in LOCALES:
        names = json.loads((out / f"locales/{locale}/ItemCraft.json").read_text())
        assert names["901"]["name"] == locale + " Axe"


def test_weighted_npc_candidates_are_preserved():
    assert npc_roster("1:1,2:4,3:0,invalid,4") == [
        {"id": "1", "weight": 1}, {"id": "2", "weight": 4}, {"id": "4", "weight": 1},
    ]



def test_natural_and_compound_identifiers():
    assert record_id({"Id": "101"}, 0, "ItemMarketCategory") == "101"
    assert record_id({"clueId": "2060"}, 0, "PursuitJournalClue") == "2060"
    assert record_id({"class": "Adamant"}, 0, "Character") == "Adamant"
    assert record_id({"FK_doodad": "123", "phaseId": "4"}, 0, "DoodadPhase") == "123-4"
    assert record_id({"drawBoxId": "10", "itemId": "2"}, 99, "DrawBox") == "10"


def test_variant_and_compound_text_keys():
    assert text_fields({"TXT_QUEST_0000009010_ADAMANT_NAME": "A quest"}, "Quest", "9010", {"class": "Adamant"}) == {"name": "A quest"}
    assert text_fields({"TXT_QUESTPROGRESS_0000000010_0000000002_PROGRESSDESC": "Find the item"}, "QuestProgress", "10-2") == {"progressdesc": "Find the item"}
    assert text_fields({"TXT_DIALOGUE_0000000010_0000000001_TEXT": "Hello"}, "Dialogue", "10-1") == {"text": "Hello"}



def test_coordinate_fields_keep_world_points_and_drop_ui_positions():
    fields = {
        "position": '{"x": 392038, "y": -167072, "z": -25174}',
        "eyeTranslate": '{"x": 0, "y": 0, "z": 0}',
        "volumeBox": '{"min":{"x": -10, "y": -20}, "max":{"x": 10, "y": 20}}',
    }
    assert coordinate_fields({key: scalar(value) for key, value in fields.items()}, "Interaction") == [
        {"x": 392038.0, "y": -167072.0, "z": -25174.0, "source": "position"}
    ]
    assert coordinate_fields({"position": {"x": 1, "y": 2}}, "CustomizingPreset") == []

import json

from palworld.basecamp import run_basecamp


def test_building_choices_share_one_requirement_across_client_formats(tmp_path):
    raw = tmp_path / "DataTable/BaseCamp"
    raw.mkdir(parents=True)
    level = {"Level": 20}
    task = {
        **level,
        "BuildObject1": "ItemChest",
        "BuildObjectNum1": 2,
        "BuildObject2": ["OilPump", "OilPump02"],
        "BuildObjectNum2": 1,
        "BuildObject3": [],
        "BuildObjectNum3": 1,
    }
    for name, row in (("LevelData", level), ("Task", task)):
        (raw / f"DT_BaseCamp{name}.json").write_text(
            json.dumps([{"Rows": {"20": row}}]), encoding="utf-8"
        )

    result = run_basecamp(tmp_path, tmp_path / "out")
    assert result["levels"][0]["tasks"] == [
        {"object": "ItemChest", "count": 2},
        {"object": "OilPump", "alternatives": ["OilPump02"], "count": 1},
    ]

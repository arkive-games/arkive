"""Emit CMS catalogs, localized text, linked world markers and WebP map tiles.

Inputs are FModel-compatible exports made with GAME_ArcheAgeChronicles and
matching usmap mappings. Game content and machine configuration stay outside
this source repository. All CSV parsing uses the standard CSV reader.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

LOCALES = {"en-US": "en", "ja-JP": "ja", "ko-KR": "ko", "pt-BR": "pt-BR", "zh-CN": "zh-CN", "zh-TW": "zh-TW"}
PRIMARY = ["Item", "PerkNode", "Npc", "Quest", "ItemCraft", "Achievement", "AdventureObject", "Zone", "TradeGood", "Housing", "CookRecipe", "Memo", "StatusEffect", "Skill", "Doodad", "Gathering"]
ID_COLUMNS = ("id", "Id", "craftId", "conditionId", "clueId", "key", "type", "world", "name")
COMPOSITE_KEYS = {
    "Character": ("class",), "Dialogue": ("id", "sequenceOrder"),
    "DialogueSelection": ("id", "sequenceOrder", "selectOrder"),
    "Caption": ("id", "sequenceOrder"), "QuestProgress": ("id", "sequenceId"),
    "ContentsGuide": ("Id", "Order"), "DoodadPhase": ("FK_doodad", "phaseId"),
}
GROUP_KEYS = {
    "DrawBox": "drawBoxId", "VoucherGroup": "VoucherGroupId",
    "LootCondition": "lootGroupId", "LootItem": "lootGroupId",
    "ItemOptionValue": "optionId",
}
INVALID_NAMES = re.compile(r"^PC\s*:|do not translate|\btest\b|\ud14c\uc2a4\ud2b8|\ubbf8\uc0ac\uc6a9|\uc0ac\uc6a9\uc548\ud568|^none$", re.I)
PLACEHOLDER_TEXT = re.compile(r"^(?:do not translate|none|n/?a|tbd)$", re.I)


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def write(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def clean_text(value: str) -> str:
    """Remove locres control padding while preserving authored line breaks."""
    return value.replace("\x00", "").replace("\r\n", "\n").strip()


def usable_translation(value: str | None, source: str | None, english: str | None, locale: str) -> bool:
    if value is None or not clean_text(value):
        return False
    value = clean_text(value)
    if locale != "ko-KR" and source is not None and value == clean_text(source):
        return False
    if locale != "en-US" and PLACEHOLDER_TEXT.fullmatch(value) and english and clean_text(english) != value:
        return False
    return True


def scalar(value: str):
    if value == "True":
        return True
    if value == "False":
        return False
    if re.fullmatch(r"-?\d+(?:\.\d+)?", value):
        return float(value) if "." in value else int(value)
    if value.startswith(("[", "{")) or '\":' in value:
        try:
            return json.loads(value if value.startswith(("[", "{")) else "{" + value + "}")
        except (ValueError, TypeError):
            pass
    return value


def record_id(row: dict[str, str], index: int, table: str = "") -> str:
    if table in COMPOSITE_KEYS:
        return "-".join(row[column] for column in COMPOSITE_KEYS[table])
    if table in GROUP_KEYS:
        return row[GROUP_KEYS[table]]
    return next((row[k] for k in ID_COLUMNS if row.get(k)), str(index + 1))


def text_fields(strings: dict[str, str], table: str, row_id: str, row: dict | None = None) -> dict[str, str]:
    parts = row_id.split("-") if table in COMPOSITE_KEYS else [row_id]
    identity = "_".join(part.zfill(10) for part in parts)
    if table == "Quest":
        identity += "_" + (row or {}).get("class", "None").upper()
    key = f"TXT_{table.upper()}_{identity}_"
    return {suffix.lower(): clean_text(value) for suffix in ("NAME", "TITLE", "DESC", "DESCRIPTION", "TEXT", "PROGRESSDESC", "QUESTCOMPLETEDESC", "CONTROLGUIDETEXT", "SOURCEDESC", "DISCOVEREDNAME") if (value := strings.get(key + suffix)) and clean_text(value)}


def merge_translation(english: dict, translated: dict, source: dict, locale: str) -> dict:
    return {**english, **{key: clean_text(value) for key, value in translated.items()
                        if usable_translation(value, source.get(key), english.get(key), locale)}}


def public_record(name: str) -> bool:
    return bool(name.strip()) and not INVALID_NAMES.search(name)

WORLD_MIN_X, WORLD_MAX_X = -918000, 918000
WORLD_MIN_Y, WORLD_MAX_Y = -1173000, 1275000
SKIP_COORDINATE_KEYS = {"min", "max", "size", "rotation", "scale", "translation", "volumeBox"}
NON_WORLD_COORDINATE_TABLES = {"CustomizingCamera", "CustomizingPreset", "HousingPreset", "HousingPresetDoodad", "LobbyCamera", "LobbySpawnPoint", "UnitGroupModel", "BoidsUserParameters", "AmbientSkeletalMeshActor", "PaidShopProductItem"}


def coordinate_fields(fields: dict[str, object], table: str) -> list[dict[str, object]]:
    """Collect authored world points embedded in CMS scalar/JSON fields."""
    if table in NON_WORLD_COORDINATE_TABLES:
        return []
    points: list[dict[str, object]] = []
    seen: set[tuple[float, float, float]] = set()

    def visit(value: object, path: tuple[str, ...]) -> None:
        if isinstance(value, dict):
            lowered = {str(key).lower(): val for key, val in value.items()}
            x, y = lowered.get("x"), lowered.get("y")
            if isinstance(x, (int, float)) and isinstance(y, (int, float)):
                if WORLD_MIN_X <= x <= WORLD_MAX_X and WORLD_MIN_Y <= y <= WORLD_MAX_Y and (abs(x) >= 2000 or abs(y) >= 2000) and not any(part.lower() in SKIP_COORDINATE_KEYS for part in path[-1:]):
                    z = lowered.get("z", 0)
                    z = z if isinstance(z, (int, float)) else 0
                    key = (float(x), float(y), float(z))
                    if key not in seen:
                        seen.add(key)
                        points.append({"x": round(float(x), 2), "y": round(float(y), 2), "z": round(float(z), 2), "source": ".".join(path) or "coordinates"})
            for key, child in value.items():
                visit(child, (*path, str(key)))
        elif isinstance(value, list):
            for index, child in enumerate(value):
                visit(child, (*path, str(index)))

    visit(fields, ())
    return points


def load_locale_strings(content: Path, culture: str) -> dict[str, str]:
    cms = content / "Design/CMS"
    strings = {}
    for name in ("L10N", "L10NUIText", "L10NEnumName"):
        strings.update({r["key"]: clean_text(r["sourceString"]) for r in read_csv(cms / culture / f"{name}.csv") if r.get("sourceString")})
    # The cooked localization package is the game's authoritative text source.
    # CMS CSVs remain a fallback for rows absent from the locres export.
    locres = content / f"Localization/String/{culture}/String.json"
    if locres.exists():
        payload = json.loads(locres.read_text(encoding="utf-8"))
        for section in payload.values():
            if isinstance(section, dict):
                strings.update({str(key): clean_text(str(value)) for key, value in section.items() if value is not None})
    return strings


def localized_value(languages: dict[str, dict[str, str]], locale: str, key: str) -> str:
    english = languages["en-US"].get(key)
    translated = languages[locale].get(key)
    if usable_translation(translated, languages["ko-KR"].get(key), english, locale):
        return clean_text(translated or "")
    return clean_text(english or "")


def emit_catalogs(content: Path, output: Path, resources: Path):
    cms = content / "Design/CMS"
    languages = {locale: load_locale_strings(content, culture) for locale, culture in LOCALES.items()}
    icons = {r["id"]: r["icon"].split(".")[0].removeprefix("/Game/") for r in read_csv(cms / "Icon.csv") if r.get("icon", "").startswith("/Game/")}
    tables = {}
    catalog = []
    source_rows = {p.stem: read_csv(p) for p in cms.glob("*.csv")}
    item_rows = {r["id"]: r for r in source_rows.get("Item", [])}
    for path in sorted(cms.glob("*.csv")):
        table = path.stem
        rows = source_rows[table]
        records = []
        texts = {locale: {} for locale in LOCALES}
        seen = set()
        grouped = {}
        for index, row in enumerate(rows):
            rid = record_id(row, index, table)
            if table in GROUP_KEYS:
                grouped.setdefault(rid, []).append(row)
                if len(grouped[rid]) > 1:
                    continue
            if rid in seen:
                rid += "-" + str(index + 1)
            seen.add(rid)
            english = text_fields(languages["en-US"], table, rid, row)
            source = text_fields(languages["ko-KR"], table, rid, row)
            fallback_name = row.get("name", "") if table in PRIMARY else ""
            if table == "ItemCraft":
                item_id = row.get("FK_item", "")
                english = text_fields(languages["en-US"], "Item", item_id)
                source = text_fields(languages["ko-KR"], "Item", item_id)
            if table == "AdventureObject":
                fallback_name = languages["en-US"].get("EX5AdventureObjectType_" + row.get("type", ""), "")
            name = english.get("name") or english.get("title") or source.get("name") or fallback_name
            # Technical tables remain available in the complete database, while
            # unnamed and explicitly marked test rows stay out of normal catalogs.
            field_values = {k: scalar(v) for k, v in row.items() if v not in ("", None)}
            record = {"id": rid, "fields": field_values, "public": public_record(name)}
            coordinates = coordinate_fields(field_values, table)
            if coordinates:
                record["coordinates"] = coordinates
            icon_row = item_rows.get(row.get("FK_item", ""), {}) if table == "ItemCraft" else row
            icon = icons.get(icon_row.get("FK_iconId", "") or icon_row.get("icon", ""))
            if icon:
                record["icon"] = icon
            records.append(record)
            for locale in LOCALES:
                translated = text_fields(languages[locale], "Item" if table == "ItemCraft" else table, row.get("FK_item", rid) if table == "ItemCraft" else rid, row)
                if table == "AdventureObject":
                    translated["name"] = localized_value(languages, locale, "EX5AdventureObjectType_" + row.get("type", "")) or name
                merged = merge_translation(english, translated, source, locale)
                merged["name"] = merged.get("name") or merged.get("title") or name or f"{table} #{rid}"
                texts[locale][rid] = merged
        if table in GROUP_KEYS:
            for record in records:
                record["fields"] = {GROUP_KEYS[table]: scalar(record["id"]), "entries": [
                    {key: scalar(value) for key, value in entry.items() if value not in ("", None)}
                    for entry in grouped[record["id"]]
                ]}
        tables[table] = records
        write(output / f"wiki/{table}.json", records)
        for locale, text in texts.items():
            write(output / f"locales/{locale}/{table}.json", text)
        catalog.append({"id": table, "count": len(records), "publicCount": sum(r["public"] for r in records), "primary": table in PRIMARY})
    # Enum values have authored translations independent of record names.
    for locale in LOCALES:
        labels = {key: localized_value(languages, locale, key) for key in languages["en-US"] if key.startswith("EX5")}
        write(output / f"locales/{locale}/labels.json", {key: value for key, value in labels.items() if value})
    return tables, languages, icons, catalog


def npc_roster(value: str) -> list[dict]:
    result = []
    for part in value.split(","):
        pieces = part.strip().split(":")
        if pieces[0].isdigit() and pieces[0] != "0":
            weight = int(pieces[1]) if len(pieces) > 1 and pieces[1].isdigit() else 1
            if weight > 0:
                result.append({"id": pieces[0], "weight": weight})
    return result


def gathering_position(point: dict, sector: dict, sector_width: int) -> dict:
    """Restore world coordinates from the client's one-based sector index."""
    # BuiltData sector indexes start at 1. The local position is stored after
    # subtracting the zero-based sector origin, so index 1 maps to offset 0.
    return {**point, "x": point["x"] + (sector["x"] - 1) * sector_width,
            "y": point["y"] + (sector["y"] - 1) * sector_width}


GENERIC_MAP_ICON = "UI/Graphic/Texture/Icon/WorldMap/UI_Icon_WM_PointerMarker"

def emit_markers(content: Path, output: Path, tables, icons):
    root = content / "Data/BuiltData/Maps/ArcheWorld"
    index = {table: {r["id"]: r for r in rows} for table, rows in tables.items()}
    markers = {}
    seen = set()
    def add(key, position, table, rid, subtype, layer, extra=None):
        if key in seen or not isinstance(position, dict) or "x" not in position or "y" not in position:
            return
        if not (-918000 <= position["x"] <= 918000 and -1173000 <= position["y"] <= 1275000):
            return
        seen.add(key)
        row = index.get(table, {}).get(str(rid), {})
        if table == "Npc" and not row.get("public"):
            return
        item = {"id": str(key), "x": round(position["x"], 2), "y": round(position["y"], 2), "z": round(position.get("z", 0), 2), "table": table, "recordId": str(rid), "subtype": subtype, "layer": layer}
        item.update(extra or {})
        marker_icon = index.get("MapMarker", {}).get(subtype, {}).get("fields", {}).get("icons_default")
        icon = row.get("icon") or icons.get(str(marker_icon))
        if not icon and table in {"Npc", "AdventureObject", "Doodad", "Gathering", "TradingPost"}:
            icon = GENERIC_MAP_ICON
        if icon:
            item["icon"] = icon
        markers.setdefault(table, []).append(item)
    for path in sorted(root.glob("DataLayers/**/*.json")):
        layer = path.parent.name
        if "dungeon" in layer.lower():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        if path.name == "spot_object.json":
            for sector in data.get("sectors", []):
                for obj in sector.get("spotObjects", []):
                    for kind in obj.get("types", []):
                        for kind_name, value in kind.items():
                            table = {"adventureObject": "AdventureObject", "doodad": "Doodad"}.get(kind_name)
                            if table and isinstance(value, dict):
                                rid = str(value.get("cmsId", ""))
                                fields = index.get(table, {}).get(rid, {}).get("fields", {})
                                subtype = fields.get("overrideMapMarkerType") or fields.get("type") or fields.get("mapMarkerType") or table
                                add(obj.get("key", f"{layer}-{obj['id']}"), obj.get("position"), table, rid, str(subtype), layer)
        elif path.name == "npc_spawner.json":
            for sector in data.get("spawnerSectors", []):
                for spawner in sector.get("spawners", []):
                    sid = str(spawner.get("cmsId", ""))
                    raw_ids = str(index.get("NpcSpawner", {}).get(sid, {}).get("fields", {}).get("npc", ""))
                    roster = npc_roster(raw_ids)
                    if not roster:
                        continue
                    rid = next((n["id"] for n in roster if index.get("Npc", {}).get(n["id"], {}).get("public")), roster[0]["id"])
                    points = spawner.get("pointList", {}).get("points", [])
                    for number, point in enumerate(points):
                        npc_fields = index.get("Npc", {}).get(rid, {}).get("fields", {})
                        category = str(npc_fields.get("mapMarkerType") or npc_fields.get("category") or "Npc")
                        add(f"{spawner['id']}-{number}", point, "Npc", rid, category, layer, {"npcCandidates": roster})
        elif path.name == "tradingpost.json":
            for post in data.get("tradingPosts", []):
                add(f"trade-{post['cmsId']}", post.get("tradeWagonParkingPos"), "TradingPost", post["cmsId"], "TradingPost", layer)
    origin = next(r for r in read_csv(content / "Design/CMS/OriginMap.csv") if r["world"].endswith("/ArcheWorld.ArcheWorld"))
    sector_width = int(origin["sectorWidth"])
    details = json.loads((content / "Design/ResourceTable/GatheringDetailTable.json").read_text(encoding="utf-8"))[0]["Rows"]
    for sector in json.loads((root / "gathering.json").read_text(encoding="utf-8")).get("gatheringSectors", []):
        for number, point in enumerate(sector.get("gatheringPoints", [])):
            detail = details.get(str(point.get("gatheringDetailRowId")), {})
            rid = detail.get("CmsId", point.get("gatheringDetailRowId", ""))
            asset = str(detail.get("AssetData", [{}])[0].get("FoliageAsset", {}).get("AssetPathName", ""))
            subtype = "Mining" if any(s in asset for s in ("Rock", "Iron", "Ore", "Stone")) else "Logging" if any(s in asset for s in ("Tree", "Wood")) else "Gathering"
            sector_key = sector["sectorIndex"]
            add(f"g-{sector_key['x']}-{sector_key['y']}-{number}", gathering_position(point["position"], sector_key, sector_width), "Gathering", rid, subtype, "Gathering")
    locations = {}
    for table, values in markers.items():
        for marker in values:
            ids = [n["id"] for n in marker.get("npcCandidates", [])] or [marker["recordId"]]
            for rid in dict.fromkeys(ids):
                locations.setdefault(table, {}).setdefault(rid, []).append(marker)
    for table, values in locations.items():
        for rid, points in values.items():
            write(output / f"locations/{table}/{rid}.json", points)
            if rid in index.get(table, {}):
                index[table][rid]["locations"] = len(points)
        write(output / f"wiki/{table}.json", tables.get(table, []))
    summary = []
    for table, values in markers.items():
        write(output / f"map/{table}.json", values)
        summary.append({"table": table, "count": len(values), "subtypes": dict(Counter(m["subtype"] for m in values))})
    return summary


def emit_art(content: Path, resources: Path, skip_maps=False):
    from PIL import Image, ImageChops, ImageEnhance, ImageFilter, ImageOps
    Image.MAX_IMAGE_PIXELS = None
    root = content / "UI/Graphic/Texture"
    images = [p for p in root.rglob("*.png") if "/Worldmap_" not in p.as_posix()]
    def convert(path):
        relative = path.relative_to(content).with_suffix(".webp")
        target = resources / relative
        if target.exists() and target.stat().st_mtime >= path.stat().st_mtime:
            return
        target.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(path) as image:
            image.thumbnail((1024, 1024))
            image.save(target, "WEBP", quality=88)
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(convert, images))

    def hand_drawn_map(image):
        """Turn the client capture into a warm ink-and-paper atlas while keeping its geometry."""
        raw = image.convert("RGB")
        gray = ImageOps.grayscale(raw)
        base = ImageOps.colorize(gray, black=(64, 56, 47), white=(226, 216, 188))
        muted = ImageEnhance.Color(raw).enhance(0.18)
        muted = ImageEnhance.Contrast(muted).enhance(0.72)
        styled = Image.blend(base, muted, 0.24)

        edges = ImageOps.autocontrast(gray.filter(ImageFilter.FIND_EDGES))
        ink = edges.point(lambda value: min(96, value * 2))
        styled = Image.composite(Image.new("RGB", raw.size, (76, 64, 51)), styled, ink)

        red, green, blue = raw.split()
        blue_gap = ImageChops.subtract(blue, red).point(lambda value: 255 if value > 35 else 0)
        blue_gap_green = ImageChops.subtract(blue, green).point(lambda value: 255 if value > 25 else 0)
        water = ImageChops.multiply(blue_gap, blue_gap_green)
        void = gray.point(lambda value: 255 if value < 18 else 0)
        water = ImageChops.lighter(water, void)
        paper = Image.new("RGB", raw.size, (205, 196, 170))
        return Image.composite(paper, styled, water)

    if not skip_maps:
        # Each authored capture is 12K square with power-of-two storage padding.
        # Downsample captures independently so the full 36K x 48K image is never allocated.
        world = Image.new("RGB", (6144, 8192))
        for x in range(3):
            for y in range(4):
                path = root / f"Common/WorldMap/Worldmap_12K/WorldmapVT_{x}_{y}.png"
                with Image.open(path) as image:
                    crop = image.crop((0, 0, 12288, 12288))
                    world.paste(crop.resize((2048, 2048), Image.Resampling.LANCZOS), (x * 2048, y * 2048))
        world = hand_drawn_map(world)
        overview = world.copy()
        overview.thumbnail((1200, 1600))
        overview.save(resources / "world.webp", "WEBP", quality=90)
        for level in range(5):
            image = world if level == 0 else world.resize((6144 // 2**level, 8192 // 2**level), Image.Resampling.LANCZOS)
            for x in range((image.width + 511) // 512):
                for y in range((image.height + 511) // 512):
                    target = resources / f"tiles/archeworld/{level}/{x}_{y}.webp"
                    target.parent.mkdir(parents=True, exist_ok=True)
                    tile = Image.new("RGB", (512, 512), (65, 119, 217))
                    tile.paste(image.crop((x*512, y*512, min(image.width, x*512+512), min(image.height, y*512+512))), (0, 0))
                    tile.save(target, "WEBP", quality=88)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw", type=Path, required=True)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--resources", type=Path, required=True)
    parser.add_argument("--build", default="unversioned export")
    parser.add_argument("--art", action="store_true")
    parser.add_argument("--skip-maps", action="store_true")
    args = parser.parse_args()
    content = args.raw / "X5/Content"
    args.resources.mkdir(parents=True, exist_ok=True)
    tables, languages, icons, catalog = emit_catalogs(content, args.data, args.resources)
    markers = emit_markers(content, args.data, tables, icons)
    source_hash = hashlib.sha256((content / "Design/CMS/Item.csv").read_bytes()).hexdigest()
    manifest = {"game": "ArcheAge Chronicles", "build": args.build, "sourceHash": source_hash, "locales": list(LOCALES), "tables": catalog, "markerGroups": markers, "map": {"id": "archeworld", "name": "Erenor", "type": "world", "tileWidth": 512, "tileHeight": 512, "tilesCountX": 12, "tilesCountY": 16, "tileLevels": 4, "isVisible": True, "worldBounds": {"min": {"x": -918000, "y": -1173000}, "max": {"x": 918000, "y": 1275000}}, "orientation": {"pxAxis": "X", "flipX": False, "flipY": False}}}
    write(args.data / "manifest.json", manifest)
    if args.art:
        emit_art(content, args.resources, args.skip_maps)
    print(json.dumps({"tables": len(catalog), "rows": sum(t["count"] for t in catalog), "markers": sum(t["count"] for t in markers), "locales": list(LOCALES)}))

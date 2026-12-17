"""Build the Silver Palace city map from a UEX Content export."""

import argparse
from collections import Counter
import json
from pathlib import Path
import re
from PIL import Image
import struct


def wire(b):
    i = 0

    def num():
        nonlocal i
        v = 0
        for shift in range(0, 70, 7):
            n = b[i]
            i += 1
            v |= (n & 127) << shift
            if n < 128:
                return v
        raise ValueError("Invalid varint")

    while i < len(b):
        k = num()
        match k % 8:
            case 0:
                v = num()
            case 1:
                v = struct.unpack_from("<d", b, i)[0]
                i += 8
            case 5:
                v = struct.unpack_from("<f", b, i)[0]
                i += 4
            case 2:
                n = num()
                if i + n > len(b):
                    raise ValueError("Truncated table")
                v = b[i : i + n]
                i += n
            case _:
                raise ValueError(k)
        yield k >> 3, v


def rows(client, k):
    """Read flat table rows using the embedded proto2 declaration and vector lists."""
    f = client / (k + ".data")
    d = dict(wire(f.read_bytes()))
    fields = {
        int(i): (n, t, r)
        for r, t, n, i in re.findall(
            r"(optional|repeated) (\w+) (\w+) = (\d+);", d[1].decode()
        )
        if n != "items"
    }
    for _, b in wire(d[2]):
        a = {}
        for i, v in wire(b):
            n, t, r = fields[i]
            if isinstance(v, bytes):
                if t == "bytes":
                    v = v.decode("utf8")
                elif "StringList" in t:
                    v = [j.decode(errors="replace") for _, j in wire(v)]
            if r == "repeated":
                a.setdefault(n, []).append(v)
            else:
                a[n] = v
        yield a


# Names here are actor suffixes, including the game's spelling of SkyChesh.
KINDS = {
    "ChestSmall": "small",
    "ChestMedium": "medium",
    "ChestLarge": "large",
    "SkyChesh": "sky",
    "SafeBox": "safe",
    "MailBox": "mail",
    "PersistenceWoodBox": "crate",
    "PersistenceBoxBase": "supply",
    "Box": "ornament",
    "Battery": "battery",
    "Snail": "snail",
    "WhiteSand": "sand",
    "Mistletoe": "mistletoe",
    "Silver": "silver",
    "PersistencePainting": "painting",
    "milk": "milk",
    "bread": "bread",
    "food": "food",
    "apple": "apple",
    "cake": "cake",
    "BBQ": "bbq",
    "drunk": "drink",
    "Cafe": "coffee",
    "flower": "flower",
    "pisa": "pizza",
    "pijiu": "beer",
}


def collection_kind(actor):
    if actor.endswith("CollectableDoor"):
        return "door"
    if "Phonograph" in actor:
        return "record"
    if any(piece in actor for piece in ("Book", "Scroll", "Paper")):
        return "document"
    suffix = actor.split("_")[-1].rstrip("0123456789")
    return KINDS.get(suffix, "other")


def city(block):
    return int(str(block)[:3]) in (100, 103, 104, 105, 106)


def monster_data(client):
    """Resolve visible patrol members, not reinforcements or battle waves."""
    root = client.parents[2] / "LogicRes"

    def data(path, field=None):
        table = json.loads((root / (path + ".json")).read_bytes())[0]["Rows"]
        return {r[field] if field else int(k): r for k, r in table.items()}

    npc = "DevelopGame/NPCMonster/DataTable/PatrolMonster"
    types = data(npc + "TypeTable", "TypeID")
    instances = data("Configs/Data/DT_BattleMonsterInstance")
    monsters = data("Configs/Data/DT_BattleMonster")
    names = {r["ID"]: r["Name"] for r in rows(client, "c_monsterinfotable")}

    def roster(group):
        members = Counter()
        ranks = {}
        for member in group["Monsters"]:
            kind = member["TypeID"]["ID"]
            battle = types[kind]["BattleMonsterID"]
            # Some patrols point to a variant instance. For the missing
            # security variant 3100301 the patrol type itself is the archetype.
            key = battle
            if battle not in monsters:
                key = kind if battle == 3100301 else instances[battle]["ArcheTypeID"]
            tier = monsters[key]["MonsterType"].split("::")[-1]
            rank = {"Elite": 1, "SBoss": 2, "Boss": 2}.get(tier, 0)
            ranks[names[key]] = max(rank, ranks.get(names[key], 0))
            members[names[key]] += 1
        roster = sorted(members.most_common(), key=lambda item: -ranks[item[0]])
        return {"members": roster, "rank": ranks[roster[0][0]]}

    patrols = data(npc + "ClusterTable", "ClusterID")
    templates = data(npc + "ClusterTemplateTable", "ClusterID")
    areas = data("Configs/Data/DT_BattleArea_NoReparam", "BattleAreaID")
    periods = list(rows(client, "p_gametimetable"))
    static = {}
    for r in rows(client, "p_patrolmonsterclustertable"):
        group = patrols.get(r["ID"])
        if not city(r["BlockID"]) or not group or not group["BattleAreaID"]:
            continue
        area = areas[group["BattleAreaID"]]
        if area["LocatedMapID"] != r["BlockID"] // 10**9:
            raise ValueError(f"Patrol on wrong layer: {r['ID']}")
        # BornPosition is local to a moving group. Use the associated
        # battle area's world center as a stable search anchor.
        pos = area["BattleAreaTransform"]["Translation"]
        details = roster(group)
        if r["Time"] not in (0, 31):
            details["periods"] = [
                t["Name"] for t in periods if r["Time"] & (1 << t["TagBitMaskID"])
            ]
        if r["Weather"] not in (0, 15):
            details["weather"] = {2: "rain", 13: "dry"}[r["Weather"]]
        static[r["ID"]] = (r, [pos[k] for k in "XYZ"], details)
    encounters = {
        r["TemplateID"]: roster(templates[r["TemplateID"]])
        for suffix in ("poiquest", "questmain")
        for r in rows(client, "c_taskpersistenttable_" + suffix)
        if r["SystemType"] == 11 and city(r["MapID"])
    }
    return static, encounters


def unlock_resolver(client, patrols, encounters):
    def index(name):
        return {r["ID"]: r for r in rows(client, name)}

    locks = index("p_lockinstancetable")
    steps = index("p_tasksteps_poiquest")
    actions = index("p_taskactions_poiquest")
    spawns = {
        r["TemplateID"]: r["Position"][1:]
        for r in rows(client, "c_taskpersistenttable_poiquest")
        if r["SystemType"] == 11
    }
    puzzles = client.parents[2] / "LogicRes/DevelopGame/Puzzles"

    def resolve(row):
        kind = row.get("CollectUnlockType")
        if not kind:
            return {}
        (target,) = row["UnlockParam"]
        if kind == 1:
            return {"unlock": {"type": "battle"}, **patrols[target][2]}
        if kind == 3:
            lock = locks[target]
            return {
                "unlock": {
                    "type": "pick",
                    "level": lock["Difficulty"],
                    "pin": bool(lock["IsConsumeLockPin"]),
                }
            }
        if kind == 2:
            (action,) = [
                actions[i]
                for i in steps[target]["actions"]
                if actions[i]["target_type"] in (33, 1013)
            ]
            ref = int(action["client_param1"])
            if action["target_type"] == 1013:
                return {
                    **encounters[ref],
                    "unlock": {
                        "type": "encounter",
                        "position": [round(float(x)) for x in spawns[ref]],
                    }
                }
            props = json.loads((puzzles / f"DA_Puzzle_{ref}.json").read_bytes())[0][
                "Properties"
            ]
            objects = Counter(o["InteractingObjectID"] for o in props["PuzzleObjects"])
            position = [round(props["Location"][k]) for k in "XYZ"]
            # Battery, pedestal and wire; or throwable jellyfish and matching targets.
            if objects[4801] and objects[4809] and objects[4805]:
                return {"unlock": {"type": "battery", "position": position}}
            if objects[1209001] in (2, 3) and objects[1209001] == sum(
                objects[i] for i in (1209003, 1209005, 1209006)
            ):
                return {
                    "unlock": {
                        "type": "throw",
                        "count": objects[1209001],
                        "position": position,
                    }
                }
        raise ValueError(f"Unknown unlock condition on {row['ID']}")

    return resolve


EVENT_KINDS = {
    1820300013: "enigma",
    1820300012: "sweep",
    1820300014: "commission",
    1820100004: "danger",
    1820100037: "crisis",
    1820100038: "nightmare",
}


def locations(client):
    def names(table):
        return {r["ID"]: r["NameID"] for r in rows(client, table)}

    zones, streets, districts = map(
        names, ("c_zonedata", "c_regiondata", "c_subregiondata")
    )
    path = (
        client.parents[2]
        / "LogicRes/DevelopGame/WorldSubRegion/DT_WorldSubRegionDataTable.json"
    )
    regions = json.loads(path.read_bytes())[0]["Rows"]
    boxes = []
    for key, region in regions.items():
        block = int(key)
        if block not in districts or not city(block):
            continue
        origin = region["OriginData"]
        for rect in region["BoxList"]:
            x0, y0, x1, y1 = (
                (origin[axis] + rect[corner][axis]) * 100
                for corner in ("Min", "Max")
                for axis in ("X", "Y")
            )
            boxes.append((block, x0, y0, x1, y1))

    def locate(block, layer, x, y):
        if block not in districts:
            # Map-wide anchors have no block ID. Prefer the containing brush on
            # their own floor, then the matching surface footprint.
            for world in (layer, 100):
                block = next(
                    (
                        bid
                        for bid, x0, y0, x1, y1 in boxes
                        if bid // 10**9 == world and x0 <= x < x1 and y0 <= y < y1
                    ),
                    None,
                )
                if block:
                    break
        if not block:
            return [zones[layer * 1000 + 1]]
        return [zones[block // 10**6], streets[block // 1000], districts[block]]

    return locate


def collection_names(client):
    # Regional exploration identifies the chest tier. A safe shares the fine
    # chest counter but has its own interaction label.
    names = {
        200: 1810100103,
        201: 1810100104,
        203: 1810100104,
        202: 1810100105,
        301: 1810100106,
        302: 1810100107,
        6204: 1831300007,
        304: 1831300007,
    }
    books = {
        r["ItemID"]
        for r in rows(client, "c_collectionbookcontenttable")
        if r.get("ItemID")
    }
    items = {r["ID"]: r.get("Name") for r in rows(client, "c_itemuitable")}
    drops = {
        r["ID"]: r.get("FixedDrop", []) for r in rows(client, "p_droptable_system")
    }
    contents = {}
    for template in rows(client, "p_collectiontable"):
        rewards = [
            item for drop in template.get("DropID", []) for item in drops.get(drop, [])
        ]
        # These containers expose a shared interaction, not a unique title.
        # Keep their fixed contents searchable without naming a box after loot.
        if 2020011 <= template["ID"] <= 2020020 or template["ID"] == 2010101:
            contents[template["ID"]] = [
                (items[int(item)], int(amount))
                for item, amount in (entry.split("=") for entry in rewards)
            ]
        if len(rewards) > 1:
            rewards = [
                reward for reward in rewards if int(reward.split("=")[0]) in books
            ]
        if len(rewards) != 1:
            continue
        item = int(rewards[0].split("=")[0])
        if item != 1 and items.get(item):
            names.setdefault(template["ID"], items[item])
    return names, contents


def has_position(coords):
    # Empty quest anchors can be encoded as ["FVector", ""].
    return len(coords) == 3 and all(c != "" for c in coords) and any(map(float, coords))


def markers(client):
    patrols, encounters = monster_data(client)
    resolve_unlock = unlock_resolver(client, patrols, encounters)
    locate = locations(client)
    names, contents = collection_names(client)

    def table(name):
        return rows(client, name)

    def index(name, key):
        return {r["ID"]: r[key] for r in table(name)}

    templates = index("p_collectiontable", "UUID")
    entries = index("c_interactingobjectentrytable", "InteractingActorTypeID")
    actors = index("c_interactingactortypetable", "TargetActorPath")

    def point(source, row, kind, xyz, block, *, area=None, title=None, **extra):
        x, y, *z = map(float, xyz)
        layer = int(str(block)[:3])
        if title:
            extra["title"] = title
        place = locate(area or block, layer, x, y)
        if layer != 100 and place[1:2] != [1010500178]:
            # Surface ownership and the client scene are independent. Every
            # underground world in this build has one named sewer district.
            extra["surface"] = place
            place = locate(layer * 10**9 + 1001001, layer, x, y)
        return dict(
            id=f"{source}-{row['ID']}",
            kind=kind,
            x=x,
            y=y,
            z=z[0] if z else 0,
            layer=layer,
            place=place,
            **extra,
        )

    for r, pos, details in patrols.values():
        kind = "elite" if details["rank"] else "patrol"
        yield point("patrol", r, kind, pos, r["BlockID"], title=details["members"][0][0], **details)

    for r in table("p_worldcollectobjtable"):
        if r["BlockID"] // 10**9 != 100:
            continue
        actor = actors.get(entries.get(templates[r["TemplateID"]]), "").split(".")[0]
        yield point(
            "collection",
            r,
            collection_kind(actor),
            [r["PosX"], r["PosY"], r["PosZ"]],
            r["ClientBlockID"],
            area=r["BlockID"],
            title=names.get(r["TemplateID"]),
            **({"rewards": contents[r["TemplateID"]]} if r["TemplateID"] in contents else {}),
            **resolve_unlock(r),
        )

    saves = {i["ID"] for i in table("p_savepointtemplatetable")}
    warps = {i["ID"] for i in table("p_teleportpointtemplatetable")}
    for r in table("p_functionalnpctable_main"):
        if not city(r["MapID"]):
            continue
        if r["TemplateID"] in saves:
            kind = "save"
        elif r["TemplateID"] in warps:
            kind = "warp"
        else:
            continue
        yield point(
            "npc",
            r,
            kind,
            r["Position"][1:],
            r["MapID"],
            title=1010500211 if kind == "warp" else None,
        )

    info = {r["ID"]: r.get("NameID") for r in table("c_functionalnpcinfo")}
    duct_names = {r["ID"]: info[r["InfoID"]] for r in table("c_ductinfotable")}
    for source, kind, coord, block in [
        ("c_maplandmark", "landmark", "Position", "MapID"),
        ("p_ductinstanceobject", "duct", "Location", "SubRegionID"),
        ("c_claim", "seat", "Position", "MapID"),
        ("c_collectionenrichmentarea", "gather", "Location", None),
    ]:
        for r in table(source):
            scope = r[block] if block else 100
            if city(scope):
                if source == "c_claim" and not actors.get(
                    entries.get(r["InteractingEntityID"]), ""
                ).endswith("Chair_C"):
                    continue
                title = (
                    r.get("TextID")
                    or r.get("TitleNameID")
                    or duct_names.get(r.get("DuctType"))
                )
                yield point(source, r, kind, r[coord][1:], scope, title=title)

    # A POI flag, its UI entry and its persistent actors can describe the
    # same event. Keep the quest ID stable across coordinate corrections.
    flags = {r["ID"] for r in table("c_poiflag") if city(r["MapID"])}
    steps = index("p_tasksteps_poiquest", "actions")
    actions = {r["ID"]: r for r in table("p_taskactions_poiquest")}
    tasks = index("p_taskslist_poiquest", "steps")
    mapped = {}
    for r in table("c_tasktaskuitable_poi"):
        key = r["ID"]
        world = r.get("WorldID", 0)
        if not city(world) or not r.get("task_name"):
            continue
        pos = r.get("POI_Point")
        if not pos:
            pos = next(
                (
                    a["client_param1"]
                    for step in tasks[key]
                    for action in steps[step]
                    if (a := actions[action]).get("target_type") == 1
                    and a["MapID"] == world
                ),
                None,
            )
        if not pos:
            raise ValueError(f"Missing event position: {key}")
        kind = EVENT_KINDS.get(r.get("task_typeid"), "reference")
        mapped[key] = r["task_name"]
        yield point(
            "quest",
            r,
            kind,
            pos.split(","),
            world,
            area=r.get("SubregionID"),
            title=r["task_name"],
            note=r.get("task_desc"),
            # The duplicated grid repair 1002 has a stray combat objective.
            goal=None if key == 1002 else r.get("tasktarget_desc"),
            approximate=not r.get("POI_Point"),
        )
    if flags - mapped.keys():
        raise ValueError(f"Unresolved flags: {flags - mapped.keys()}")

    quests = {}
    for r in table("c_taskpersistenttable_poiquest"):
        if (
            r["TaskID"] not in mapped
            and city(r["MapID"])
            and has_position(r["Position"][1:])
        ):
            key = r["TaskID"]
            if key not in quests or r["StepID_Start"] < quests[key]["StepID_Start"]:
                quests[key] = r
    for key, r in quests.items():
        yield point("quest", {"ID": key}, "reference", r["Position"][1:], r["MapID"])

    # Use a positioned objective or actor only for named city quests.
    # Unpublished QA scenarios and an unresolved string from the test build.
    excluded = {1590001001, 1500100541, 1551002001, 1500100016, 1500100974, 1591002001}
    stories = {
        r["ID"]: r
        for r in table("c_tasktaskuitable")
        if r.get("task_name") and r["task_name"] not in excluded
    }
    starts = {}
    for r in table("c_taskpersistenttable_questmain"):
        key = r["TaskID"]
        if key in stories and city(r["MapID"]) and has_position(r["Position"][1:]):
            starts.setdefault(key, []).append(
                (r["StepID_Start"], 1, r["MapID"], r["Position"][1:])
            )
    origins = index("p_tasksteps_questmain", "origin_task_id")
    for r in table("p_taskactions_questmain"):
        key = origins.get(r["origin_step"])
        if key in stories and r.get("target_type") == 1 and city(r["MapID"]):
            pos = r.get("client_param1", "").split(",")
            if has_position(pos):
                starts.setdefault(key, []).append(
                    (r["origin_step"], 0, r["MapID"], pos)
                )
    emitted = set()
    for key, anchors in starts.items():
        r = stories[key]
        for _, _, world, pos in sorted(anchors):
            p = point("story", r, "story", pos, world, title=r["task_name"])
            if len(p["place"]) != 3:
                continue
            identity = (world, p["x"], p["y"], p["z"], p["title"])
            if identity not in emitted:
                emitted.add(identity)
                yield p
            break

    for suffix, kind in [("poiquest", "eventMob"), ("questmain", "storyMob")]:
        for r in table("c_taskpersistenttable_" + suffix):
            if r["SystemType"] != 11 or not city(r["MapID"]):
                continue
            if not has_position(r["Position"][1:]):
                continue
            task = r["TaskID"]
            if suffix == "questmain" and task not in stories:
                continue
            details = encounters[r["TemplateID"]]
            yield point(
                kind, r, "boss" if details["rank"] == 2 else kind,
                r["Position"][1:], r["MapID"], title=details["members"][0][0],
                task=stories[task]["task_name"] if suffix == "questmain" else mapped.get(task),
                **details,
            )


def translations(client, points):
    ids = {
        key
        for p in points
        for key in (*p["place"], *p.get("surface", []), p.get("title"), p.get("note"), p.get("goal"))
        if key
    }
    ids.update(key for p in points for key, _ in p.get("rewards", []))
    ids.update(key for p in points for key, _ in p.get("members", []))
    ids.update(key for p in points for key in p.get("periods", []))
    ids.update(p["task"] for p in points if p.get("task"))
    return {
        lang: {
            r["ID"]: re.sub(r"</?Highlight[^>]*>|</>", "", r["TransInfo"])
            for prefix in ("c_", "c_task_", "c_startup_")
            for r in rows(client, prefix + lang)
            if r["ID"] in ids and r.get("TransInfo")
        }
        for lang in ("zh", "en")
    }


def city_data(client):
    # Match the previous release's saved IDs even when two templates point
    # to the same named target. Keep separate layers and heights independent.
    aliases = {f"c_poiflag-{r['ID']}": f"quest-{r['ID']}" for r in rows(client, "c_poiflag") if city(r["MapID"])}
    unique = {}
    points = []
    for p in markers(client):
        if p.get("title") and p["id"].startswith(("quest-", "npc-")):
            key = tuple(p[k] for k in ("kind", "title", "layer", "x", "y", "z"))
            if key in unique:
                aliases[p["id"]] = unique[key]
                continue
            unique[key] = p["id"]
        points.append(p)
    names = translations(client, points)
    ids = {p["id"] for p in points}
    if not points or len(ids) != len(points):
        raise ValueError("Empty or duplicate marker IDs")
    for key, target in aliases.items():
        aliases[key] = aliases.get(target, target)
        if aliases[key] not in ids:
            raise ValueError(f"Lost marker alias {key}")
    for p in points:
        required = [*p["place"], *([p["title"]] if "title" in p else [])]
        required.extend(key for key, _ in p.get("members", []))
        required.extend(p.get("periods", []))
        if p.get("task"):
            required.append(p["task"])
        if len(p["place"]) != 3 or not all(names["zh"].get(i) for i in required):
            raise ValueError(f"Missing location or name: {p['id']}")
    return {"points": points, "names": names, "aliases": aliases}


def build(content, data, resource):
    client = content / "TableData/Binary/Client"
    cfg = next(r for r in rows(client, "c_maptable") if r["ID"] == 1)
    # The exported city fills only the middle of the virtual tile grid.
    tiles = {
        (int(k[3:]), r["ID"]): v[0]
        for r in rows(client, "c_maptile_sp")
        for k, v in r.items()
        if k.startswith("ID_")
    }
    left, top = map(min, zip(*tiles))
    right, bottom = map(max, zip(*tiles))
    nx, ny = right - left + 1, bottom - top + 1
    tw, th = map(int, cfg["TileSize"][1:])
    cx, cy = map(float, cfg["MapCenterPosInWorld"][1:3])
    rate = cfg["PixelSizeRate"]
    x0 = cx + (left - cfg["TileColNum"] / 2) * tw * rate
    y0 = cy + (top - cfg["TileRowNum"] / 2) * th * rate
    x1, y1 = x0 + nx * tw * rate, y0 + ny * th * rate
    meta = dict(
        id="city",
        type="world",
        isVisible=True,
        tileWidth=tw,
        tileHeight=th,
        tilesCountX=nx,
        tilesCountY=ny,
        worldBounds=dict(min=dict(x=x0, y=y0), max=dict(x=x1, y=y1)),
        orientation=dict(pxAxis="X", flipX=False, flipY=False),
    )
    dataset = city_data(client)
    points = dataset["points"]
    for p in points:
        if not (x0 <= p["x"] < x1 and y0 <= p["y"] < y1):
            raise ValueError(p)
    art = content / "UI/Common/Atlas/Sprites/CommonSubModule/MapUI/CBT2_Map"
    resource.mkdir(exist_ok=True, parents=True)
    for y in range(ny):
        for x in range(nx):
            tid = tiles[x + left, y + top]
            with Image.open(art / f"SP_WP_{tid}.png") as im:
                if im.size != (tw, th):
                    raise ValueError(f"Unexpected size: {tid}")
                im.convert("RGB").save(resource / f"{x}_{y}.webp", quality=89)
    data.mkdir(exist_ok=True, parents=True)
    (data / "city.json").write_text(
        json.dumps(
            {"map": meta, **dataset},
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf8",
    )
    print(len(points), Counter(p["kind"] for p in points))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ["content", "data", "resource"]:
        parser.add_argument(arg, type=Path)
    args = parser.parse_args()
    build(args.content, args.data, args.resource)

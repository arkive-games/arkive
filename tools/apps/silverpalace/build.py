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


def unlock_resolver(client):
    def index(name):
        return {r["ID"]: r for r in rows(client, name)}

    groups = index("p_patrolmonsterclustertable")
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
        if kind == 1 and target in groups:
            return {"unlock": {"type": "battle"}}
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


def markers(client):
    resolve_unlock = unlock_resolver(client)

    def table(name):
        return rows(client, name)

    def index(name, key):
        return {r["ID"]: r[key] for r in table(name)}

    templates = index("p_collectiontable", "UUID")
    entries = index("c_interactingobjectentrytable", "InteractingActorTypeID")
    actors = index("c_interactingactortypetable", "TargetActorPath")

    def point(source, row, kind, xyz, block, **extra):
        x, y, *z = map(float, xyz)
        return dict(
            id=f"{source}-{row['ID']}",
            kind=kind,
            x=x,
            y=y,
            z=z[0] if z else 0,
            layer=int(str(block)[:3]),
            **extra,
        )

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
        yield point("npc", r, kind, r["Position"][1:], r["MapID"])

    for source, kind, coord, block in [
        ("c_maplandmark", "landmark", "Position", "MapID"),
        ("c_poiflag", "flag", "Position", "MapID"),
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
                yield point(source, r, kind, r[coord][1:], scope)

    # Use one anchor per quest, not a pin for every intermediate step.
    quests = {}
    for r in table("c_taskpersistenttable_poiquest"):
        if city(r["MapID"]) and any(map(float, r["Position"][1:])):
            key = r["TaskID"]
            if key not in quests or r["StepID_Start"] < quests[key]["StepID_Start"]:
                quests[key] = r
    for key, r in quests.items():
        yield point("quest", {"ID": key}, "quest", r["Position"][1:], r["MapID"])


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
    points = list(markers(client))
    if not points or len({p["id"] for p in points}) != len(points):
        raise ValueError("Empty or duplicate marker IDs")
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
        json.dumps(dict(map=meta, points=points), separators=(",", ":")),
        encoding="utf8",
    )
    print(len(points), Counter(p["kind"] for p in points))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ["content", "data", "resource"]:
        parser.add_argument(arg, type=Path)
    args = parser.parse_args()
    build(args.content, args.data, args.resource)

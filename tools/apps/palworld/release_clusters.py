"""Recover published cluster membership from the exact frozen spawn files."""
from collections import defaultdict
from io import BytesIO
import json
from subprocess import check_output
from zipfile import ZipFile

from .maps.cluster import cluster_points
from .maps.common import round2
from .maps.orientation import Orientation
from .maps.transform import make_transform, make_inverse_transform


def members(data, ref, radius=200):
    archive = ZipFile(BytesIO(check_output(
        ["git", "archive", "--format=zip", ref, "maps.json", "spawns", "markers"], cwd=data)))
    result = {}
    for meta in json.loads(archive.read("maps.json"))["maps"]:
        mid = meta["id"]
        bounds = {side: {k.upper(): v for k, v in xy.items()} for side, xy in meta["worldBounds"].items()}
        size = (meta["tilesCountX"] * meta["tileWidth"], meta["tilesCountY"] * meta["tileHeight"])
        o = meta["orientation"]
        orientation = Orientation(o["pxAxis"], o["flipX"], o["flipY"])
        transform = make_transform(bounds, orientation, *size)
        inverse = make_inverse_transform(bounds, orientation, *size)
        rows = defaultdict(list)
        for row in json.loads(archive.read(f"markers/{mid}.json"))["markers"]:
            if row["category"] == "pal":
                rows[row["subtype"]].append(row)
        # The spawn export rounds world cm to integers. The cluster pipeline
        # rounds both member pixels and the resulting centroid to 0.01 pixel.
        eps = {k: 0.51 + 0.02 * (bounds["max"][k] - bounds["min"][k]) / min(size) for k in "XY"}
        for species, actual in rows.items():
            file = f"spawns/{species}.json"
            if file not in archive.namelist():
                continue
            source = json.loads(archive.read(file))["maps"].get(mid, {}).get("points", [])
            px = []
            for p in source:
                x, y = transform({"X": p["x"], "Y": p["y"]})
                px.append(dict(x=round2(x), y=round2(y), z=p["z"], world=(p["x"], p["y"], p["z"])))
            pending = defaultdict(list)
            for c in cluster_points(px, radius):
                loc = inverse(c["x"], c["y"])
                hits = [r for r in actual if r.get("count", 1) == len(c["items"])
                        and abs(r["x"] - loc["X"]) <= eps["X"] and abs(r["y"] - loc["Y"]) <= eps["Y"]
                        and abs(r["z"] - c["z"]) <= 0.52]
                if len(hits) == 1:
                    pending[hits[0]["id"]].append(frozenset(p["world"] for p in c["items"]))
            if len(pending) == len(actual) and all(len(groups) == 1 for groups in pending.values()):
                for key, groups in pending.items():
                    result[key] = (mid, species, groups[0])
    return result


def compare_clusters(old, new):
    index = defaultdict(set)
    for oid, (mid, species, points) in old.items():
        for xyz in points:
            index[mid, species, xyz].add(oid)
    parents = defaultdict(set)
    children = defaultdict(set)
    for nid, (mid, species, points) in new.items():
        for xyz in points:
            for oid in index.get((mid, species, xyz), ()):
                parents[nid].add(oid)
                children[oid].add(nid)
    return {n: next(iter(p)) for n, p in parents.items()
            if len(p) == 1 and len(children[next(iter(p))]) == 1}, parents, children

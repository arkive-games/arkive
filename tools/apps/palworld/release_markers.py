"""Build a conservative 1.1 candidate, retaining unresolved legacy records.

This is not clearance to publish the candidate. The audit lists both sides of
unresolved identities; never infer a match from ordinal or nearest position.
"""
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from subprocess import check_output

from .release_artwork import BASE, SOURCE, read_revision, write
from .release_clusters import compare_clusters, members

MAPS = ("MainWorld", "WorldTree")
GUIDE = "Stylish Pal Tamer"


def fingerprint(row, label):
    name = label.get("name")
    if name and row["subtype"] in {"fieldBoss", "ancientShrine"}:
        name = "".join(c for c in unicodedata.normalize("NFKC", name).casefold() if c.isalnum())
    icon = None if row["subtype"] == "wanted" else row.get("icon")
    return (row["subtype"], row["x"], row["y"], row["z"], name,
            icon, row.get("image"), row.get("pal"), row.get("lootArea"))


def migrate(data: Path, report: Path):
    types = read_revision(data, SOURCE, "types.json")
    can_complete = {s["id"] for c in types["categories"] for s in c["subtypes"] if s.get("canComplete")}
    langs = sorted(p.name for p in (data / "locales").iterdir() if p.is_dir())
    assert len(langs) == 17
    audit = []
    new_to_old = {}
    written = {}
    policies = []
    old_members, new_members = (members(data, rev) for rev in (BASE, SOURCE))
    pairs, parents, children = compare_clusters(old_members, new_members)
    by_old_cluster = {o: n for n, o in pairs.items()}
    allocation = {}
    for mid in MAPS:
        path = f"markers/{mid}.json"
        old, new = [read_revision(data, ref, path)["markers"] for ref in (BASE, SOURCE)]
        labels = [{lng: read_revision(data, ref, f"locales/{lng}/{path}") for lng in langs}
                  for ref in (BASE, SOURCE)]
        groups = []
        for rows, strings in zip((old, new), labels):
            grouped = defaultdict(list)
            for row in rows:
                grouped[fingerprint(row, strings["en-US"].get(row["id"], {}))].append(row)
            groups.append(grouped)
        before, after = groups
        by_id = {r["id"]: r for r in new}
        output, archive = [], []
        localized = {lng: {} for lng in langs}
        retained = set()
        accepted = set()

        def add(row, public, side):
            src = row["id"]
            result = {**row, "id": public, "indexInSubtype": int(public.rsplit("-", 1)[1])}
            (output if side == 1 else archive).append(result)
            if side == 1:
                new_to_old[src] = public
                accepted.add(src)
            else:
                retained.add(public)
            for lng in langs:
                if src in labels[side][lng]:
                    localized[lng][public] = labels[side][lng][src]
            policies.append((result, side))

        for row in old:
            key = fingerprint(row, labels[0]["en-US"].get(row["id"], {}))
            candidates = after.get(key, [])
            if row["category"] == "pal" and row["id"] in old_members:
                nid = by_old_cluster.get(row["id"])
                if nid:
                    add(by_id[nid], row["id"], 1)
                else:
                    add(row, row["id"], 0)
            elif (row["id"] == "WorldTree-effigyPinkCat-9" and
                  sum(r["subtype"] == row["subtype"] and (r["x"], r["y"]) == (row["x"], row["y"]) for r in old) == 1):
                same = [r for r in new if r["subtype"] == row["subtype"] and (r["x"], r["y"]) == (row["x"], row["y"])]
                assert len(same) == 1 and (row["z"], same[0]["z"]) == (22170, 22096.43)
                add(same[0], row["id"], 1)
            elif len(before[key]) == len(candidates) == 1 and candidates[0]["id"] not in pairs:
                add(candidates[0], row["id"], 1)
            else:
                add(row, row["id"], 0)

        hist = check_output(["git", "log", "--format=", "-U0", BASE, SOURCE, "--", path], cwd=data)
        high = defaultdict(int)
        for typ, number in re.findall(rb'"id": "' + mid.encode() + rb'-([^"\n]+)-(\d+)"', hist):
            typ = typ.decode()
            high[typ] = max(high[typ], int(number))
        if mid == "MainWorld":
            matches = [r for r in new if r["subtype"] == "npc"
                       and labels[1]["en-US"].get(r["id"], {}).get("name") == GUIDE]
            assert len(matches) == 1 and matches[0]["id"] not in accepted
            assert all(v.get("name") != GUIDE for v in labels[0]["en-US"].values())
            high["npc"] += 1
            add(matches[0], f"MainWorld-npc-{high['npc']}", 1)
        matched = set(accepted)
        for row in new:
            if row["id"] not in accepted:
                typ = row["subtype"]
                high[typ] += 1
                public = f"{mid}-{typ}-{high[typ]}"
                add(row, public, 1)
                allocation[row["id"]] = public

        for side, rows, strings in zip(("legacy-retained", "active-fresh"), (old, new), labels):
            for r in rows:
                if (r["id"] not in retained if side == "legacy-retained" else r["id"] in matched):
                    continue
                k = fingerprint(r, strings["en-US"].get(r["id"], {}))
                audit.append(dict(map=mid, side=side, subtype=r["subtype"], id=r["id"],
                                  xyz=[r["x"], r["y"], r["z"]], name=k[4], icon=r.get("icon"),
                                  canComplete=r["subtype"] in can_complete,
                                  cluster=r["category"] == "pal",
                                  overlaps=[v["id"] for v in before.get(k, []) + after.get(k, [])]))
        for lng in langs:
            rel = f"locales/{lng}/{path}"
            write(data, f"atlas/1.1.0.106683/{rel}", localized[lng])
            (data / rel).write_bytes(check_output(["git", "show", BASE + ":" + rel], cwd=data))
        (data / path).write_bytes(check_output(["git", "show", BASE + ":" + path], cwd=data))
        written[mid] = (output, archive)
    for row, side in policies:
        if side and (ref := row.get("warpTo")):
            row["warpTo"] = {**ref, "id": new_to_old[ref["id"]]}
    valid = {row["id"] for bundle in written.values() for rows in bundle for row in rows}
    assert len(valid) == sum(len(rows) for bundle in written.values() for rows in bundle)
    for mid, (rows, archive) in written.items():
        assert all(not r.get("warpTo") or r["warpTo"]["id"] in valid for r in rows)
        assert len(rows) == len(read_revision(data, SOURCE, f"markers/{mid}.json")["markers"])
        write(data, f"atlas/1.1.0.106683/markers/{mid}.json", {"markers": rows, "archived": archive})
    report.write_text(json.dumps({"rows": audit, "activeIds": new_to_old, "fresh": allocation,
                                  "clusterProof": {"old": len(old_members), "new": len(new_members),
                                  "oneToOne": len(pairs), "merged": {k: sorted(v) for k,v in parents.items() if len(v)>1},
                                  "split": {k: sorted(v) for k,v in children.items() if len(v)>1}}}, indent=1), encoding="utf-8")
    print(Counter((r["map"], r["side"]) for r in audit))

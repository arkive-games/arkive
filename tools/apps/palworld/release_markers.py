"""Build a conservative 1.1 candidate, retaining unresolved legacy records.

This is not clearance to publish the candidate. The audit lists both sides of
unresolved identities; never infer a match from ordinal or nearest position.
"""
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from subprocess import check_output

from .release_artwork import BASE, SOURCE, read_revision, write

MAPS = ("MainWorld", "WorldTree")
GUIDE = "Stylish Pal Tamer"


def fingerprint(row, label):
    return (row["subtype"], row["x"], row["y"], row["z"], label.get("name"),
            row.get("icon"), row.get("image"), row.get("pal"), row.get("lootArea"))


def migrate(data: Path, report: Path):
    types = read_revision(data, SOURCE, "types.json")
    can_complete = {s["id"] for c in types["categories"] for s in c["subtypes"] if s.get("canComplete")}
    langs = sorted(p.name for p in (data / "locales").iterdir() if p.is_dir())
    assert len(langs) == 17
    audit = []
    new_to_old = {}
    written = {}
    policies = []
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
        output = []
        localized = {lng: {} for lng in langs}
        retained = set()
        accepted = set()

        def add(row, public, side):
            src = row["id"]
            result = {**row, "id": public, "indexInSubtype": int(public.rsplit("-", 1)[1])}
            output.append(result)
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
            if len(before[key]) == len(candidates) == 1:
                add(candidates[0], row["id"], 1)
            else:
                add(row, row["id"], 0)

        if mid == "MainWorld":
            matches = [r for r in new if r["subtype"] == "npc"
                       and labels[1]["en-US"].get(r["id"], {}).get("name") == GUIDE]
            assert len(matches) == 1 and matches[0]["id"] not in accepted
            assert all(v.get("name") != GUIDE for v in labels[0]["en-US"].values())
            history = check_output(["git", "log", "--format=", "-U0", BASE, SOURCE,
                                    "--", path], cwd=data)
            used = [int(n) for n in re.findall(rb'"id": "MainWorld-npc-(\d+)"', history)]
            add(matches[0], f"MainWorld-npc-{max(used) + 1}", 1)

        for side, rows, strings in zip(("legacy-retained", "candidate-held"), (old, new), labels):
            for r in rows:
                if (r["id"] not in retained if side == "legacy-retained" else r["id"] in accepted):
                    continue
                k = fingerprint(r, strings["en-US"].get(r["id"], {}))
                audit.append(dict(map=mid, side=side, subtype=r["subtype"], id=r["id"],
                                  xyz=[r["x"], r["y"], r["z"]], name=k[4], icon=r.get("icon"),
                                  canComplete=r["subtype"] in can_complete,
                                  cluster=r["category"] == "pal",
                                  overlaps=[v["id"] for v in before.get(k, []) + after.get(k, [])]))
        for lng in langs:
            write(data, f"locales/{lng}/{path}", localized[lng])
        written[mid] = output
    for row, side in policies:
        if side and (ref := row.get("warpTo")):
            row["warpTo"] = {**ref, "id": new_to_old[ref["id"]]}
    valid = {row["id"] for rows in written.values() for row in rows}
    assert len(valid) == sum(map(len, written.values()))
    for mid, rows in written.items():
        assert all(not r.get("warpTo") or r["warpTo"]["id"] in valid for r in rows)
        write(data, f"markers/{mid}.json", {"markers": rows})
    report.write_text(json.dumps({"rows": audit, "accepted": new_to_old}, indent=1), encoding="utf-8")
    print(Counter((r["map"], r["side"]) for r in audit))

"""Prepare the 1.1 artwork bridge from the two frozen, authorized git exports.

Run against a clean candidate checkout before stamping its data. Never infer
marker identity from image names, enumeration order, or coordinate proximity.
"""
import json
import hashlib
from pathlib import Path
from subprocess import check_output

BASE = "e2497b1f07bbe5d0cdf4d72cf0559516596e623c"
SOURCE = "8f2f1628f4147f7458651b985fb5e12efa62fbd1"
RELEASE = "1.1.0.106683"


def read_revision(repo, revision, path):
    return json.loads(check_output(["git", "show", f"{revision}:{path}"], cwd=repo))


def write(repo, path, obj):
    (repo / path).parent.mkdir(parents=True, exist_ok=True)
    (repo / path).write_bytes(json.dumps(obj, indent=1, ensure_ascii=False).encode("utf-8"))


def stamp(data):
    # This artifact repository contains only LF-normalized JSON. Hash the
    # published bytes, not a Windows checkout's automatic CRLF conversion.
    digest = hashlib.sha256()
    paths = check_output(["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=data).decode().split("\0")
    for name in sorted(filter(None, paths)):
        if name == "version.json":
            continue
        if not name.endswith(".json"):
            raise ValueError(f"Unrecognized artifact content: {name}")
        digest.update(name.encode() + b"\0" + (data / name).read_bytes().replace(b"\r\n", b"\n"))
    write(data, "version.json", {"version": digest.hexdigest()[:12], "gameVersion": RELEASE, "markerRelease": RELEASE})


def prepare(data: Path, resources: Path):
    old = read_revision(data, BASE, "dungeon-layouts.json")
    new = read_revision(data, SOURCE, "dungeon-layouts.json")
    by_key = {(r["dungeon"], r["variant"]): r for r in old["layouts"]}
    immutable = resources / "releases" / RELEASE
    for index, row in enumerate(new["layouts"]):
        key = (row["dungeon"], row["variant"])
        path = f"layouts/{key[0]}_{key[1]}.webp"
        if (immutable / path).is_file():
            new["layouts"][index] = {**by_key[key], "updatedLayout": {**row, "artworkRelease": RELEASE}}
    write(data, "dungeon-layouts.json", new)
    maps = read_revision(data, SOURCE, "maps.json")
    for row in maps["maps"]:
        if not (immutable / "tiles" / row["id"]).is_dir():
            raise ValueError(f"Missing immutable tiles for {row['id']}")
        row["artworkRelease"] = RELEASE
    write(data, f"atlas/{RELEASE}/maps.json", maps)
    (data / "maps.json").write_bytes(check_output(["git", "show", BASE + ":maps.json"], cwd=data))
    merchants = read_revision(data, SOURCE, "merchants.json")
    icons = {p.stem for p in (resources / "icons").glob("*.webp")}
    for merchant in merchants["merchants"]:
        if merchant.get("icon") and merchant["icon"] not in icons:
            del merchant["icon"]
    write(data, "merchants.json", merchants)
    stamp(data)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path)
    parser.add_argument("resources", type=Path)
    parser.add_argument("identity_report", type=Path, help="Audit JSON outside the artifact repository")
    args = parser.parse_args()
    if args.identity_report.resolve().is_relative_to(args.data.resolve()):
        parser.error("The private audit must not be published to the artifact host")
    from .release_markers import migrate
    migrate(args.data, args.identity_report)
    prepare(args.data, args.resources)

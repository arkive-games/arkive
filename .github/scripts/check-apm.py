"""Compile a clean source tree without rewriting the contributor's checkout."""

import difflib
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory


def lines(file):
    if not file.is_file():
        return []
    text = file.read_text(encoding="utf-8")
    return re.sub(r"^<!-- Build ID: [a-f0-9]+ -->$", "", text, count=1,
                  flags=re.MULTILINE).splitlines(keepends=True)


paths = subprocess.check_output(["git", "ls-files", "-z"]).decode().split("\0")
names = {"AGENTS.md", "CLAUDE.md"}
expected = {Path(name) for name in paths if Path(name).name in names}
with TemporaryDirectory() as tmp:
    root = Path(tmp)
    for name in paths:
        if not name or Path(name) in expected or not Path(name).is_file():
            continue
        target = root / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(name, target)
    subprocess.run(["apm", "compile"], cwd=root, check=True)
    generated = {p.relative_to(root) for name in names for p in root.rglob(name)}
    failed = False
    for file in sorted(expected | generated):
        old, new = lines(file), lines(root / file)
        if old != new or file not in expected or file not in generated:
            failed = True
            print("APM output differs:", file)
            sys.stdout.writelines(difflib.unified_diff(old, new, fromfile=str(file),
                                                      tofile=str(file) + " (compiled)"))
    if failed:
        sys.exit("Stale APM instructions: compile with APM 0.28.0 and review the diff.")

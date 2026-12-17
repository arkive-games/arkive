"""Generate the mutation fusion preview from the client formula and affix groups.

Export Gameplay/Formula/ClientFormulaFuncData.luac alongside Data/Excel.
SharedSealedUtils.getSubXMatItemParams passes the total count, rare count,
mutation group, mark, accumulated XP and overflow; the last argument is the
blessing multiplier. The preview excludes inherited XP.
"""

from .common import write_json
from .env import excel_dir, require_dir
from .luac import decrypt_file
from .tables import _lua_runtime, load_strings, load_table, resolve_text
from .version import stamp_version


def fusion_table(const, groups, strings, formula, cost):
    types = {1: "basic", 2: "advanced", 3: "fool"}
    names = {key: [] for key in types.values()}
    mutations = {}
    for group in groups.values():
        if not group.get("SpecialEntryType"):
            continue
        key = types[group["SpecialEntryType"]]
        mutations[group["Group"]] = key
        name = resolve_text(group["GroupNmae"], strings).strip("<>")
        if name not in names[key]:
            names[key].append(name)

    rows = []
    for total in range(const["MinSubXMatWordNumWithSpecial"], const["XMatMaxWordNum"] + 1):
        # Exactly one slot is occupied by the mutation itself.
        for rare in range(total):
            xp = {}
            for group, key in mutations.items():
                base, overflow = formula(total, rare, group, 0, 0, 0, 1)
                # The client rounds after applying the multiplier.
                bonus, _ = formula(total, rare, group, 0, 0, 0, 2)
                factors, cash = cost(total, rare, group)
                entry = {"xp": [base, bonus], "factors": factors, "cash": cash}
                if overflow or base <= 0 or xp.setdefault(key, entry) != entry:
                    raise ValueError(f"Inconsistent fusion XP for group {group}")
                if formula(total, rare, group, 5000, 100, 20, 2) != (bonus + 100, 20):
                    raise ValueError("Fusion inheritance or blessing rule changed")
            if xp.keys() != names.keys():
                raise ValueError("Incomplete mutation groups")
            rows.append({"total": total, "rare": rare, **xp})

    normal, double = const["DivineExpAddCriticalInfo"]
    return {"rows": rows, "names": names, "chance": 100 * double / (normal + double)}


def main():
    excel = excel_dir()
    const = load_table(excel, "RelicsConstData")
    runtime = _lua_runtime()
    runtime.execute(decrypt_file(excel.parents[1] / "Gameplay/Formula/ClientFormulaFuncData.luac"))
    def client_formula(key):
        return runtime.globals()[const[key].encode()]

    data = fusion_table(
        const, load_table(excel, "XtraMatRandomGroupData"), load_strings(excel),
        client_formula("XMatDivineExpFormula"), client_formula("XMatSpecialFuseCostFormula"),
    )
    replace = client_formula("XMatChangeDivineTypeCostFormula")
    data["levels"] = []
    total = 0
    for row in load_table(excel, "XMatDivineLevelData"):
        if not row["OpenTime"].startswith("102,"):
            continue
        level = row["ID"]
        essence, cash = replace(level)
        data["levels"].append({
            "level": level, "total": total, "toNext": row["Exp"], "rate": row["DivineRate"],
            "dayOffset": row["OpenTimeArgs"][1], "essence": essence, "cash": cash,
        })
        total += row["Exp"]
    out = require_dir("GMZZ_DATA_OUT")
    write_json(out / "relics/fusion.json", data)
    stamp_version(out)


if __name__ == "__main__":
    main()

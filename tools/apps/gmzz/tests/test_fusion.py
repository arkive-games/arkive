from gmzz.fusion import fusion_table


def test_preview_and_blessed_xp_round_separately_and_costs_follow_the_mutation():
    const = {"MinSubXMatWordNumWithSpecial": 3, "XMatMaxWordNum": 6, "DivineExpAddCriticalInfo": [70, 30]}
    groups = {i: {"Group": i, "SpecialEntryType": i, "GroupNmae": f"<group {i}>"} for i in (1, 2, 3)}

    def xp(total, rare, group, mark, inherited, overflow, multiplier):
        value = {1: 408, 2: 1099.5, 3: 5363}[group] + rare
        return int(value * multiplier) + inherited, overflow

    def cost(total, rare, group):
        factors = {1: 20, 2: 53, 3: 259}[group]
        return factors, factors * 5000

    result = fusion_table(const, groups, {}, xp, cost)
    assert result["chance"] == 30
    assert len(result["rows"]) == 18
    assert result["rows"][0]["advanced"] == {"xp": [1099, 2199], "factors": 53, "cash": 265000}
    assert result["rows"][-1]["rare"] == 5

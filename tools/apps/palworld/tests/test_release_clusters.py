from palworld.release_clusters import compare_clusters
from palworld.release_markers import fingerprint


def cluster(*members):
    return ("MainWorld", "Example", frozenset(members))


def test_member_overlap_fails_closed_for_splits_merges_and_other_species():
    old = {"a": cluster(1, 2), "b": cluster(3), "c": cluster(4), "d": cluster(5)}
    new = {"x": cluster(1), "y": cluster(2), "z": cluster(3, 4), "q": cluster(5, 6),
           "different": ("WorldTree", "Example", frozenset([5]))}
    matches, parents, children = compare_clusters(old, new)
    assert matches == {"q": "d"}
    assert parents["z"] == {"b", "c"} and children["a"] == {"x", "y"}


def test_cosmetic_fugitive_icon_and_boss_whitespace_do_not_replace_point_identity():
    old = {"subtype": "wanted", "x": 1, "y": 2, "z": 3, "icon": "portrait"}
    assert fingerprint(old, {}) == fingerprint({**old, "icon": None}, {})
    boss = {**old, "subtype": "fieldBoss"}
    assert fingerprint(boss, {"name": "Boss - Lv. 25"}) == fingerprint(boss, {"name": "Boss Lv.25"})
    assert fingerprint(boss, {"name": "Boss"}) != fingerprint({**boss, "x": 8}, {"name": "Boss"})

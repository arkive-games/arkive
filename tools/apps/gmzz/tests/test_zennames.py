"""Naming patch-added packages from their Zen headers."""

from __future__ import annotations

import struct

from gmzz import zennames as mod


def _header(names: list[str], index: int, number: int = 0, flags: int = 0) -> bytes:
    """A Zen header in the shape the client writes: summary, then a name batch."""
    summary = mod.SUMMARY.pack(0, 0, index, number, flags) + bytes(28)
    encoded = []
    lengths = b""
    for name in names:
        if name.isascii():
            encoded.append(name.encode("latin-1"))
            lengths += struct.pack(">H", len(name))
        else:
            # Wide strings follow the previous one with no alignment padding.
            encoded.append(name.encode("utf-16-le"))
            lengths += struct.pack(">H", 0x8000 | len(name))
    strings = b"".join(encoded)
    batch = struct.pack("<II", len(names), len(strings)) + mod.NAME_HASH_VERSION + bytes(8 * len(names)) + lengths + strings
    return summary + batch


ICON = "/Game/Arts/UI_2/Resource/Item/Large/3001072"


def test_reads_the_package_name_the_summary_points_at():
    header = _header(["None", "PF_DXT5", "3001072", ICON], index=3)
    assert mod.summary_name(header) == (ICON, 0)


def test_a_wide_name_before_the_package_name_is_stepped_over_unaligned():
    header = _header(["Albedo", "颜色", ICON], index=2)
    assert mod.summary_name(header) == (ICON, 0)


def test_the_name_number_is_the_trailing_suffix():
    header = _header(["Foo"], index=0, number=3)
    assert mod.summary_name(header) == ("Foo_2", 0)


def test_a_header_cut_short_is_unreadable_rather_than_misread():
    header = _header(["None", ICON], index=1)
    assert mod.summary_name(header[: len(header) - 5]) is None


def test_listed_paths_follow_the_provider_layout():
    roots = mod.plugin_roots(["C7/Plugins/Wwise/Content/Audio/x.uasset\t2026-01-01"])
    assert mod.listed_path(ICON, 0, roots) == "C7/Content/Arts/UI_2/Resource/Item/Large/3001072.uasset"
    assert mod.listed_path("/Game/Maps/Town", mod.PKG_CONTAINS_MAP, roots) == "C7/Content/Maps/Town.umap"
    assert mod.listed_path("/Engine/EngineMaterials/X", 0, roots) == "Engine/Content/EngineMaterials/X.uasset"
    assert mod.listed_path("/Wwise/Audio/Event", 0, roots) == "C7/Plugins/Wwise/Content/Audio/Event.uasset"
    assert mod.listed_path("/Unknown/Thing", 0, roots) is None


def test_only_a_name_that_hashes_back_to_the_id_is_kept():
    good = mod.package_id(ICON)
    wrong = mod.package_id("/Game/Elsewhere")
    headers = {
        good: [b"garbage", _header(["None", ICON], index=1)],  # encrypted first, then plain
        wrong: [_header(["None", ICON], index=1)],  # a readable name that is not this package's
    }
    naming = mod.name_packages([good, wrong], lambda pid: iter(headers[pid]), {})
    assert naming.lines == {good: "C7/Content/Arts/UI_2/Resource/Item/Large/3001072.uasset"}
    assert naming.unreadable == 1

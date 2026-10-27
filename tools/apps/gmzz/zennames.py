"""Name the packages a hot patch added, so uex can find them by path.

CUE4Parse's Lord of Mysteries provider knows a package by its path only through
``Content/Manifest_UFSFiles_Win64.txt``: it hashes each listed path into an
IoStore package id and matches the manifest's records against that. The file
ships with the *installed* build and the client never rewrites it, so every
package a patch adds — 30,608 of them by build 2228458, the 2026-10 equipment
icons among them — is in the overlay with its bytes but without a name, and an
export by path skips it with no error. That was the gap behind "icon not found".

The client itself needs no name (it loads by id), so none is shipped anywhere
— no asset registry either. But every package carries its own: the Zen package
summary holds the package name as an index into the header's name batch. So
each new package's header is decoded, the name read out, and kept only if it
hashes back to the chunk's own id — a wrong guess cannot slip in.

Names go into the overlay's own copy of the file list, in the shape the
provider parses: ``/Game/X`` as ``C7/Content/X``, ``/Engine/X`` as
``Engine/Content/X``, and a plugin's ``/<Plugin>/X`` under the directory that
plugin already has in the base list. A root the base list does not know is
reported rather than guessed.
"""

from __future__ import annotations

import ctypes
import struct
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Iterable, Iterator

from cityhash import CityHash64

#: `EIoChunkType5.ExportBundleData`: the chunk holding a package's header and exports.
EXPORT_BUNDLE_DATA = 1
#: The FName hash algorithm id every name batch of this build carries; it marks where the batch starts.
NAME_HASH_VERSION = struct.pack("<Q", 0xC1640000)
#: `PKG_ContainsMap`, which decides `.umap` over `.uasset` in the listed path.
PKG_CONTAINS_MAP = 0x00020000
#: The Zen summary's leading fields: versioning flag, header size, name (index, number), package flags.
SUMMARY = struct.Struct("<IIIII")


def package_id(name: str) -> bytes:
    """The IoStore id of a package: CityHash64 of its lower-cased name in UTF-16, little-endian."""
    return CityHash64(name.lower().encode("utf-16-le")).to_bytes(8, "little")


def summary_name(header: bytes) -> tuple[str, int] | None:
    """The package's own name and flags from a Zen header, or None if it does not parse.

    The name batch follows the summary: a count and the string bytes' total,
    the hash-algorithm id, one 8-byte hash per name, one big-endian 16-bit
    length per name (high bit set for UTF-16), then the strings back to back.
    """
    if len(header) < SUMMARY.size:
        return None
    _, _, index, number, flags = SUMMARY.unpack_from(header, 0)
    at = header.find(NAME_HASH_VERSION, SUMMARY.size)
    if at < 8:
        return None
    count, _ = struct.unpack_from("<II", header, at - 8)
    if index >= count:
        return None
    pos = at + 8 + 8 * count
    if pos + 2 * count > len(header):
        return None
    lengths = struct.unpack_from(f">{count}H", header, pos)
    pos += 2 * count
    for i, raw in enumerate(lengths):
        size = (raw & 0x7FFF) * (2 if raw & 0x8000 else 1)
        if i == index:
            if pos + size > len(header):
                return None
            text = header[pos:pos + size]
            try:
                name = text.decode("utf-16-le") if raw & 0x8000 else text.decode("latin-1")
            except UnicodeDecodeError:
                return None
            return (name if number == 0 else f"{name}_{number - 1}"), flags
        pos += size
    return None


def listed_path(name: str, flags: int, plugin_roots: dict[str, str]) -> str | None:
    """The file-list line for a package name, or None for a root nothing maps."""
    root, _, rest = name.lstrip("/").partition("/")
    extension = ".umap" if flags & PKG_CONTAINS_MAP else ".uasset"
    if root == "Game":
        prefix = "C7/Content/"
    elif root == "Engine":
        prefix = "Engine/Content/"
    elif root in plugin_roots:
        prefix = plugin_roots[root]
    else:
        return None
    return f"{prefix}{rest}{extension}"


def plugin_roots(lines: Iterable[str]) -> dict[str, str]:
    """``{plugin: '<path>/<plugin>/Content/'}`` for every plugin directory the base list has."""
    roots: dict[str, str] = {}
    for line in lines:
        path = line.split("\t", 1)[0]
        if "/Plugins/" not in path or "/Content/" not in path:
            continue
        before = path[:path.index("/Content/")]
        plugin = before.rsplit("/", 1)[-1]
        roots.setdefault(plugin, f"{before}/Content/")
    return roots


class Oodle:
    """`OodleLZ_Decompress` from the DLL uex downloads on its first mount."""

    def __init__(self, dll: Path) -> None:
        if not Path(dll).is_file():
            raise FileNotFoundError(f"{dll} not found: set GMZZ_OODLE_DLL to oodle-data-shared.dll (uex keeps one in .uex-cache/)")
        self._fn = ctypes.CDLL(str(dll)).OodleLZ_Decompress
        self._fn.restype = ctypes.c_int64
        self._fn.argtypes = [ctypes.c_char_p, ctypes.c_int64, ctypes.c_char_p, ctypes.c_int64, ctypes.c_int, ctypes.c_int,
                             ctypes.c_int, ctypes.c_void_p, ctypes.c_int64, ctypes.c_void_p, ctypes.c_void_p,
                             ctypes.c_void_p, ctypes.c_int64, ctypes.c_int]

    def __call__(self, data: bytes, usize: int) -> bytes | None:
        out = ctypes.create_string_buffer(usize)
        done = self._fn(data, len(data), out, usize, 1, 0, 0, None, 0, None, None, None, 0, 3)
        return out.raw if done == usize else None


@dataclass
class Naming:
    #: package id -> listed path
    lines: dict[bytes, str] = field(default_factory=dict)
    unreadable: int = 0
    unmapped_roots: dict[str, int] = field(default_factory=dict)


def name_packages(
    packages: Iterable[bytes],
    headers: Callable[[bytes], Iterator[bytes]],
    roots: dict[str, str],
) -> Naming:
    """Name each package id whose header candidates yield a name hashing back to it.

    ``headers(id)`` yields the possible decodings of the package's header —
    plain and decrypted, as more blocks become needed — and the first that
    produces a verified name wins.
    """
    naming = Naming()
    for pid in packages:
        found = None
        for header in headers(pid):
            parsed = summary_name(header)
            if parsed and package_id(parsed[0]) == pid:
                found = parsed
                break
        if found is None:
            naming.unreadable += 1
            continue
        line = listed_path(found[0], found[1], roots)
        if line is None:
            root = found[0].lstrip("/").split("/", 1)[0]
            naming.unmapped_roots[root] = naming.unmapped_roots.get(root, 0) + 1
            continue
        naming.lines[pid] = line
    return naming

"""Validation of library-relative paths received from the UI.

Every path the API accepts is relative to the library root, uses forward slashes and may only
contain a conservative set of characters, so it is safe on Windows, macOS, Linux and in sync tools.
"""

import os
import re
from pathlib import Path, PurePosixPath

from .errors import InvalidPath

CACHE_DIR = ".waystone"  # regenerable per-library cache; never exposed through the API
TRASH_DIR = ".trash"  # deleted documents (storage/trash.py); not reachable as documents
# Top-level folders that hold no documents (both start with ".", which paths can't, see _SEGMENT).
NON_DOCUMENT_DIRS = frozenset({CACHE_DIR, TRASH_DIR})

# A picture in the library (storage/assets.py): `worlds/<world>/assets/<ULID>.<ext>`.
ASSET_PATH = re.compile(r"^worlds/[^/]+/assets/[0-9A-HJKMNP-TV-Z]{26}\.(png|jpg|webp)$")

# `()'+,` appear in sync tools' conflict-copy names, which the UI must be able to open.
_SEGMENT = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_\-. ()'+,]{0,127}$")
_WINDOWS_RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)),
                     *(f"LPT{i}" for i in range(1, 10))}  # fmt: skip


def validate_rel_path(rel: str, *, suffix: str | None = None) -> PurePosixPath:
    """Return `rel` as a normalised relative path, or raise InvalidPath."""
    if not rel or "\\" in rel or rel.startswith("/") or len(rel) > 512:
        raise InvalidPath(rel)
    p = PurePosixPath(rel)
    for seg in p.parts:
        if (
            not _SEGMENT.match(seg)
            or seg.endswith((".", " "))
            or seg.split(".")[0].upper() in _WINDOWS_RESERVED
        ):
            raise InvalidPath(rel)
    if p.parts[0] == CACHE_DIR:
        raise InvalidPath(rel)
    if suffix is not None and p.suffix != suffix:
        raise InvalidPath(rel)
    return p


def resolve_in(root: Path, rel: PurePosixPath) -> Path:
    """Join a validated relative path onto `root`, refusing anything that escapes it."""
    full = (root / Path(*rel.parts)).resolve()
    if not full.is_relative_to(root.resolve()):
        raise InvalidPath(str(rel))
    return full


def to_rel(root: Path, full: Path) -> str:
    return plain_path(full).resolve().relative_to(plain_path(root).resolve()).as_posix()


# Windows limits ordinary paths to 260 characters (MAX_PATH) unless long paths are enabled
# system-wide, which they usually aren't. Libraries often sit deep inside OneDrive folders, so all
# storage I/O goes through the extended-length form, which allows ~32,000 characters (#13).
_EXTENDED = "\\\\?\\"
_EXTENDED_UNC = _EXTENDED + "UNC\\"


def long_path(path: Path) -> Path:
    """The path to use for file I/O: extended-length on Windows (for absolute paths)."""
    if os.name != "nt" or not path.is_absolute():
        return path
    s = str(path)
    if s.startswith(_EXTENDED):
        return path
    if s.startswith("\\\\"):  # network share: \\server\share -> \\?\UNC\server\share
        return Path(_EXTENDED_UNC + s[2:])
    return Path(_EXTENDED + s)


def plain_path(path: Path) -> Path:
    """Undo `long_path` (for display and for comparing paths)."""
    s = str(path)
    if s.startswith(_EXTENDED_UNC):
        return Path("\\\\" + s[len(_EXTENDED_UNC) :])
    if s.startswith(_EXTENDED):
        return Path(s[len(_EXTENDED) :])
    return path

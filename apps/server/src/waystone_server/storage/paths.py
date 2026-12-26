"""Validation of library-relative paths received from the UI.

Every path the API accepts is relative to the library root, uses forward slashes and may only
contain a conservative set of characters, so it is safe on Windows, macOS, Linux and in sync tools.
"""

import re
from pathlib import Path, PurePosixPath

from .errors import InvalidPath

CACHE_DIR = ".waystone"  # regenerable per-library cache; never exposed through the API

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
    return full.resolve().relative_to(root.resolve()).as_posix()

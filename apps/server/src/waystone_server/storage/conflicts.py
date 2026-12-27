"""Detect conflict copies created by sync tools (OneDrive, Dropbox, Google Drive, Syncthing...).

When two devices change the same file, sync tools keep both by renaming one copy next to the
original. We surface those so the DM can pick a version instead of silently losing edits.
"""

import re
from dataclasses import dataclass
from pathlib import Path

from .atomic import is_temp_file
from .paths import NON_DOCUMENT_DIRS, long_path, to_rel

_ULID = re.compile(r"^[0-9A-HJKMNP-TV-Z]{26}$")
_FIXED_NAMES = {"library", "world", "campaign", "pack"}

# Suffixes appended to the original stem. Specific patterns apply to any file...
_SPECIFIC = [
    re.compile(r"^ \(.*conflicted copy.*\)$", re.IGNORECASE),  # Dropbox, Nextcloud
    re.compile(r"^\.sync-conflict-\d{8}-\d{6}-[A-Z0-9]{7}$"),  # Syncthing
    re.compile(r"^ \(\d+\)$"),  # Google Drive, iCloud and others
]
# ...while OneDrive's "-<COMPUTERNAME>" suffix is ambiguous, so only applies to names we generate.
_ONEDRIVE = re.compile(r"^-[A-Za-z0-9_-]{1,63}$")


@dataclass(frozen=True)
class ConflictCopy:
    path: str  # the conflict copy
    original: str  # the file it conflicts with


def conflict_original(path: Path) -> Path | None:
    """If `path` looks like a conflict copy of an existing sibling, return that sibling."""
    if path.suffix != ".json":
        return None
    stem = path.stem
    for sibling in path.parent.glob("*.json"):
        if sibling == path or not stem.startswith(sibling.stem) or len(stem) == len(sibling.stem):
            continue
        rest = stem[len(sibling.stem) :]
        if any(p.match(rest) for p in _SPECIFIC):
            return sibling
        if _ONEDRIVE.match(rest) and (_ULID.match(sibling.stem) or sibling.stem in _FIXED_NAMES):
            return sibling
    return None


def find_conflict_copies(root: Path) -> list[ConflictCopy]:
    found = []
    root = long_path(root)
    for full in root.rglob("*.json"):
        if full.relative_to(root).parts[0] in NON_DOCUMENT_DIRS or is_temp_file(full):
            continue
        original = conflict_original(full)
        if original is not None:
            found.append(ConflictCopy(to_rel(root, full), to_rel(root, original)))
    found.sort(key=lambda c: c.path)
    return found

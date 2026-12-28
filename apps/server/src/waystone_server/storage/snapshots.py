"""Snapshots: full backups of a library, taken before it is upgraded (PLANNING.md §6.5 rule 3).

A snapshot is a zip of everything in the library except the regenerable cache (`.waystone/`):
documents, event logs, pictures, the trash, even sync tools' conflict copies. Snapshots live in a
local folder on this device (not in the synced library, so OneDrive doesn't copy them around),
one folder per library: `<snapshots>/<library id>/<taken at>-<reason>.zip`.

- Upgrading an older-format library always takes one first, and checks it can be read back
  before anything is written in the new format.
- Restoring one first takes a snapshot of the library as it is, so a restore can be undone too.
"""

import contextlib
import json
import os
import re
import zipfile
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import Any, Literal

from .. import __version__
from .atomic import atomic_write_bytes, encode_json, is_temp_file
from .documents import ANY_REV
from .errors import NotFound, StorageError
from .library import LIBRARY_FILE, Library, write_format
from .paths import CACHE_DIR, long_path

MANIFEST = "waystone-snapshot.json"
Reason = Literal["before-upgrade", "before-restore", "manual"]
_REASONS: tuple[Reason, ...] = ("before-upgrade", "before-restore", "manual")
_NAME = re.compile(r"^(\d{8}T\d{6}\d{3}Z)-(before-upgrade|before-restore|manual)\.zip$")

# Steps that change a library's folder layout, from format N to N+1. Documents themselves are
# upgraded by their schema migrations (ADR 0003); a step is only needed when files move.
UPGRADE_STEPS: dict[int, Callable[[Library], None]] = {}


class SnapshotFailed(StorageError):
    code = "snapshot_failed"
    status = 500


class UpgradeRefused(StorageError):
    code = "upgrade_refused"
    status = 409


@dataclass(frozen=True)
class Snapshot:
    id: str  # the zip's file name
    library_id: str
    library_name: str
    reason: Reason
    taken_at: str
    format_version: int
    app_version: str
    files: int
    size: int  # of the zip, in bytes

    def to_json(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "libraryId": self.library_id,
            "libraryName": self.library_name,
            "reason": self.reason,
            "takenAt": self.taken_at,
            "formatVersion": self.format_version,
            "appVersion": self.app_version,
            "files": self.files,
            "size": self.size,
        }


def _library_files(root: Path) -> list[tuple[str, Path]]:
    """Every file a snapshot holds: (path in the library, file)."""
    base = long_path(root)
    out = []
    for full in base.rglob("*"):
        rel = full.relative_to(base)
        if rel.parts[0] == CACHE_DIR or not full.is_file() or is_temp_file(full):
            continue
        out.append((rel.as_posix(), full))
    out.sort()
    return out


def _safe_member(name: str) -> PurePosixPath | None:
    """A zip entry's path inside the library, or None if it would land outside it (zip slip)."""
    path = PurePosixPath(name)
    if name.endswith("/") or path.is_absolute() or ".." in path.parts or "\\" in name:
        return None
    if not path.parts or path.parts[0] == CACHE_DIR or re.match(r"^[A-Za-z]:", name):
        return None
    return path


class SnapshotStore:
    def __init__(self, folder: Path) -> None:
        self.folder = folder

    def _dir(self, library_id: str) -> Path:
        if not re.fullmatch(r"[0-9A-HJKMNP-TV-Z]{26}", library_id):
            raise SnapshotFailed(f"Not a library id: {library_id}")
        return self.folder / library_id

    def take(self, library: Library, reason: Reason) -> Snapshot:
        """Zip the whole library, check the zip reads back, and only then keep it."""
        now = datetime.now(UTC)
        taken_at = now.isoformat(timespec="milliseconds").replace("+00:00", "Z")
        name = f"{now.strftime('%Y%m%dT%H%M%S')}{now.microsecond // 1000:03d}Z-{reason}.zip"
        folder = self._dir(library.id)
        folder.mkdir(parents=True, exist_ok=True)
        target = folder / name
        tmp = folder / f".{name}.part"
        files = _library_files(library.root)
        manifest = {
            "libraryId": library.id,
            "libraryName": library.name,
            "reason": reason,
            "takenAt": taken_at,
            "formatVersion": library.format_version,
            "appVersion": __version__,
            "files": len(files),
        }
        try:
            with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
                z.writestr(MANIFEST, encode_json(manifest))
                for rel, full in files:
                    z.write(full, rel)
            # Read it all back before trusting it: every entry's checksum, and nothing missing.
            with zipfile.ZipFile(tmp) as z:
                if z.testzip() is not None or len(z.namelist()) != len(files) + 1:
                    raise SnapshotFailed("The snapshot didn't read back correctly")
            os.replace(tmp, target)
        except OSError as e:
            raise SnapshotFailed(f"Couldn't back up the library: {e}") from e
        finally:
            with contextlib.suppress(FileNotFoundError):
                tmp.unlink()
        return self._info(target)

    def _info(self, path: Path) -> Snapshot:
        try:
            with zipfile.ZipFile(path) as z:
                m = json.loads(z.read(MANIFEST))
        except (OSError, KeyError, zipfile.BadZipFile, json.JSONDecodeError) as e:
            raise SnapshotFailed(f"{path.name} is not a readable snapshot") from e
        reason = m.get("reason") if m.get("reason") in _REASONS else "manual"
        return Snapshot(
            path.name,
            str(m.get("libraryId", "")),
            str(m.get("libraryName", "")),
            reason,
            str(m.get("takenAt", "")),
            int(m.get("formatVersion", 0)),
            str(m.get("appVersion", "")),
            int(m.get("files", 0)),
            path.stat().st_size,
        )

    def list(self, library_id: str) -> list[Snapshot]:
        """The library's snapshots, newest first (unreadable ones are left out)."""
        folder = self._dir(library_id)
        if not folder.is_dir():
            return []
        out = []
        for path in folder.iterdir():
            if _NAME.match(path.name):
                with contextlib.suppress(SnapshotFailed):
                    out.append(self._info(path))
        return sorted(out, key=lambda s: s.id, reverse=True)

    def _path(self, library_id: str, snapshot_id: str) -> Path:
        path = self._dir(library_id) / snapshot_id
        if not _NAME.match(snapshot_id) or not path.is_file():
            raise NotFound(snapshot_id)
        return path

    def delete(self, library_id: str, snapshot_id: str) -> None:
        self._path(library_id, snapshot_id).unlink()

    def restore(self, library: Library, snapshot_id: str) -> Snapshot:
        """Put the library back as it was in the snapshot. Returns the snapshot taken just before.

        Files are written one by one (atomically) rather than swapping folders, which Windows and
        sync tools often refuse while files are open; if it stops halfway, restoring the snapshot
        taken just before puts everything back.
        """
        path = self._path(library.id, snapshot_id)
        with zipfile.ZipFile(path) as z:
            if z.testzip() is not None:
                raise SnapshotFailed(f"{snapshot_id} is damaged; it can't be restored")
            members: dict[str, zipfile.ZipInfo] = {}
            for info in z.infolist():
                if info.filename == MANIFEST:
                    continue
                rel = _safe_member(info.filename)
                if rel is None:
                    raise SnapshotFailed(f"{snapshot_id} holds a file outside the library")
                members[rel.as_posix()] = info
            if LIBRARY_FILE not in members:
                raise SnapshotFailed(f"{snapshot_id} is not a whole library")
            if json.loads(z.read(members[LIBRARY_FILE])).get("id") != library.id:
                raise SnapshotFailed(f"{snapshot_id} is a snapshot of another library")

            before = self.take(library, "before-restore")
            root = long_path(library.root)
            for rel, full in _library_files(library.root):
                if rel not in members:
                    full.unlink(missing_ok=True)
            for rel, info in members.items():
                data = z.read(info)
                full = root / rel
                with contextlib.suppress(FileNotFoundError):
                    if full.read_bytes() == data:
                        continue
                atomic_write_bytes(full, data)
        _remove_empty_dirs(library.root)
        return before


def _remove_empty_dirs(root: Path) -> None:
    base = long_path(root)
    dirs = [p for p in base.rglob("*") if p.is_dir() and p.relative_to(base).parts[0] != CACHE_DIR]
    for d in sorted(dirs, key=lambda p: len(p.parts), reverse=True):
        with contextlib.suppress(OSError):
            d.rmdir()  # only when empty


def upgrade_library(library: Library, snapshots: SnapshotStore, to_version: int) -> Snapshot:
    """Snapshot an older-format library, then bring it up to `to_version`.

    Order matters: the layout steps, then every document still in an older format is rewritten,
    and `library.json` last. Until that last write the library still reads as needing an upgrade,
    so an upgrade that stops halfway is simply run again (from the same snapshot's safety).
    """
    if library.read_only != "upgrade_required":
        raise UpgradeRefused("This library doesn't need upgrading")
    snapshot = snapshots.take(library, "before-upgrade")
    store = library.documents
    store.read_only = library.events.read_only = None
    try:
        for version in range(library.format_version, to_version):
            if (step := UPGRADE_STEPS.get(version)) is not None:
                step(library)
        for info in store.list():
            if info.path == LIBRARY_FILE:
                continue
            try:
                stored = store.read(info.path)
            except StorageError:
                continue  # unreadable (or mid-sync): left as it is, still readable later
            if stored.migrated and not stored.read_only:
                store.write(info.path, stored.data, ANY_REV)
        write_format(library, to_version)
    finally:
        store.read_only = library.events.read_only = "upgrade_required"
    return snapshot


__all__ = [
    "UPGRADE_STEPS",
    "Snapshot",
    "SnapshotFailed",
    "SnapshotStore",
    "UpgradeRefused",
    "upgrade_library",
]

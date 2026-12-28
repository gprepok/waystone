"""Library-level trash: deleting moves documents here; only the DM empties it (§6.5 rule 8).

Layout: `.trash/<item id>/item.json` describes what was deleted, and `.trash/<item id>/files/`
holds it: one document, or a whole folder (a world with its campaigns, a campaign with its
characters and event log). The trash lives inside the library, so it syncs like everything else and
a delete on one device can be undone on another. It is never listed as documents.
"""

import json
import os
import shutil
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import Any

from .atomic import atomic_write_bytes, encode_json, is_temp_file, revision
from .documents import ANY_REV, DocumentStore
from .errors import InvalidDocument, LibraryReadOnly, NotFound, RevisionConflict, StorageError
from .ids import new_ulid
from .paths import ASSET_PATH, TRASH_DIR, long_path, resolve_in, to_rel, validate_rel_path

ITEM_FILE = "item.json"
FILES_DIR = "files"
TRASH_ITEM_VERSION = 1
# Windows: a sync tool or antivirus can briefly hold a file in the folder being moved.
_MOVE_RETRIES = (0.05, 0.1, 0.25, 0.5, 1.0)


class RestoreConflict(StorageError):
    """Something new already exists where the trashed item used to be."""

    code = "restore_conflict"
    status = 409


@dataclass(frozen=True)
class TrashResult:
    item: dict[str, Any]
    documents: list[str]  # library-relative paths of the documents moved out (or back)
    revs: dict[str, str]  # restored documents' revisions (empty when trashing)


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _move(src: Path, dst: Path) -> None:
    for delay in (*_MOVE_RETRIES, None):
        try:
            os.replace(src, dst)
            return
        except PermissionError:
            if delay is None:
                raise
            time.sleep(delay)


class Trash:
    def __init__(self, root: Path, store: DocumentStore) -> None:
        self.root = root
        self.store = store  # shares its lock, so a delete can't race a save

    @property
    def dir(self) -> Path:
        return long_path(self.root / TRASH_DIR)

    def _refuse_if_read_only(self) -> None:
        if self.store.read_only is not None:
            raise LibraryReadOnly(self.store.read_only)

    def _documents_in(self, full: Path) -> list[Path]:
        if full.is_file():
            return [full]
        return sorted(p for p in full.rglob("*.json") if not is_temp_file(p))

    def put(
        self, document: str, expected_rev: str = ANY_REV, *, folder: bool = False
    ) -> TrashResult:
        """Move `document` (or, with `folder`, the folder that contains it) to the trash.

        `expected_rev` is checked against `document`, so nothing the user hasn't seen is deleted.
        A picture (`worlds/<world>/assets/...`) goes to the trash the same way.
        """
        self._refuse_if_read_only()
        picture = ASSET_PATH.match(document) is not None
        rel_doc = validate_rel_path(document, suffix=None if picture else ".json")
        if document in self.store.guards or (picture and folder):
            raise InvalidDocument(f"{document} can't be deleted")
        rel_target = rel_doc.parent if folder else rel_doc
        if rel_target == PurePosixPath("."):
            raise InvalidDocument("The library folder itself can't be deleted")
        doc_full = long_path(resolve_in(self.root, rel_doc))
        target = long_path(resolve_in(self.root, rel_target))

        with self.store.lock:
            try:
                raw = doc_full.read_bytes()
            except FileNotFoundError:
                raise NotFound(f"{document} not found") from None
            if expected_rev != ANY_REV and expected_rev != revision(raw):
                raise RevisionConflict(document, revision(raw))
            try:
                data = {"kind": "asset"} if picture else json.loads(raw)
            except json.JSONDecodeError:
                data = {}
            moved = [] if picture else [to_rel(self.root, p) for p in self._documents_in(target)]

            item_id = new_ulid()
            item_dir = self.dir / item_id
            (item_dir / FILES_DIR).mkdir(parents=True)
            item = {
                "kind": "trash-item",
                "schemaVersion": TRASH_ITEM_VERSION,
                "id": item_id,
                "deletedAt": _now(),
                "path": rel_target.as_posix(),
                "isFolder": folder,
                "document": document,
                "documentKind": data.get("kind") if isinstance(data, dict) else None,
                "name": data.get("name") if isinstance(data, dict) else None,
                "documentCount": 1 if picture else len(moved),
            }
            # The description is written first: a crash before the move leaves an item without
            # content, which is hidden, never data without a description.
            atomic_write_bytes(item_dir / ITEM_FILE, encode_json(item))
            try:
                _move(target, item_dir / FILES_DIR / rel_target.name)
            except OSError:
                shutil.rmtree(item_dir, ignore_errors=True)  # nothing was moved
                raise
        return TrashResult(item, moved, {})

    def list(self) -> list[dict[str, Any]]:
        """Trashed items, most recently deleted first."""
        if not self.dir.is_dir():
            return []
        items = []
        for item_dir in self.dir.iterdir():
            item = self._read_item(item_dir)
            if item is not None:
                items.append(item)
        items.sort(key=lambda i: str(i.get("deletedAt", "")), reverse=True)
        return items

    def _read_item(self, item_dir: Path) -> dict[str, Any] | None:
        try:
            item = json.loads((item_dir / ITEM_FILE).read_bytes())
        except (OSError, json.JSONDecodeError):
            return None
        if not isinstance(item, dict) or not isinstance(item.get("path"), str):
            return None
        if not (item_dir / FILES_DIR / PurePosixPath(item["path"]).name).exists():
            return None  # interrupted delete: nothing was moved
        return item

    def _item(self, item_id: str) -> tuple[Path, dict[str, Any]]:
        if not item_id.isalnum():
            raise NotFound(f"Trash item {item_id} not found")
        item_dir = self.dir / item_id
        item = self._read_item(item_dir)
        if item is None:
            raise NotFound(f"Trash item {item_id} not found")
        return item_dir, item

    def restore(self, item_id: str) -> TrashResult:
        """Move a trashed item back to where it was."""
        self._refuse_if_read_only()
        with self.store.lock:
            item_dir, item = self._item(item_id)
            rel_target = validate_rel_path(item["path"])
            target = long_path(resolve_in(self.root, rel_target))
            if target.exists():
                raise RestoreConflict(f"{item['path']} already exists; move it away first")
            target.parent.mkdir(parents=True, exist_ok=True)
            _move(item_dir / FILES_DIR / rel_target.name, target)
            shutil.rmtree(item_dir, ignore_errors=True)
            restored = [] if ASSET_PATH.match(item["path"]) else self._documents_in(target)
            revs = {to_rel(self.root, p): revision(p.read_bytes()) for p in restored}
        return TrashResult(item, sorted(revs), revs)

    def purge(self, item_id: str) -> None:
        """Delete one trashed item for good. Only ever on the DM's explicit request."""
        self._refuse_if_read_only()
        with self.store.lock:
            item_dir, _ = self._item(item_id)
            shutil.rmtree(item_dir)

    def empty(self) -> int:
        """Delete everything in the trash for good. Returns the number of items removed."""
        self._refuse_if_read_only()
        items = self.list()
        for item in items:
            self.purge(str(item["id"]))
        return len(items)

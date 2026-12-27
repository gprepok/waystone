"""JSON document store: one file per document, optimistic concurrency via content revisions."""

import json
import threading
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any

from .atomic import atomic_write_bytes, encode_json, is_temp_file, revision
from .errors import InvalidDocument, LibraryReadOnly, NewerSchema, NotFound, RevisionConflict
from .migrations import Document, MigrationRegistry
from .paths import NON_DOCUMENT_DIRS, long_path, resolve_in, to_rel, validate_rel_path

if TYPE_CHECKING:
    from .schemas import SchemaSet

MAX_DOCUMENT_BYTES = 5 * 1024 * 1024

# Checks a write to a specific path: (new document, document on disk or None) -> raise to refuse.
WriteGuard = Callable[[Document, Document | None], None]

# Sentinel for `expected_rev`: overwrite whatever is on disk ("last save wins" after a warning).
ANY_REV = "*"


@dataclass(frozen=True)
class StoredDocument:
    path: str
    rev: str
    data: Document
    migrated: bool = False  # upgraded in memory; the next save persists the new format
    read_only: bool = False  # written by a newer Waystone version; saving would lose data


@dataclass(frozen=True)
class DocumentInfo:
    path: str
    size: int
    modified: float


def validate_document(data: Any) -> Document:
    if not isinstance(data, dict):
        raise InvalidDocument("A document must be a JSON object")
    if not isinstance(data.get("kind"), str) or not data["kind"]:
        raise InvalidDocument("A document needs a string 'kind'")
    version = data.get("schemaVersion")
    if not isinstance(version, int) or isinstance(version, bool) or version < 1:
        raise InvalidDocument("A document needs a positive integer 'schemaVersion'")
    return data


class DocumentStore:
    def __init__(
        self, root: Path, migrations: MigrationRegistry, schemas: "SchemaSet | None" = None
    ) -> None:
        self.root = root
        self.migrations = migrations
        self.schemas = schemas  # validates kinds that have a JSON Schema; others pass through
        self.lock = threading.Lock()  # serialises read-compare-write within this process
        # Set when the whole library must not be modified (see library.py); refuses every write.
        self.read_only: str | None = None
        # Per-path write checks; guarded paths can't be deleted through the store.
        self.guards: dict[str, WriteGuard] = {}

    def _refuse_if_read_only(self) -> None:
        if self.read_only is not None:
            raise LibraryReadOnly(self.read_only)

    def _full(self, rel: str) -> Path:
        return long_path(resolve_in(self.root, validate_rel_path(rel, suffix=".json")))

    def _current_rev(self, full: Path) -> str | None:
        try:
            return revision(full.read_bytes())
        except FileNotFoundError:
            return None

    def read(self, rel: str) -> StoredDocument:
        full = self._full(rel)
        try:
            raw = full.read_bytes()
        except FileNotFoundError:
            raise NotFound(f"{rel} not found") from None
        try:
            data = validate_document(json.loads(raw))
        except json.JSONDecodeError as e:
            raise InvalidDocument(f"{rel} is not valid JSON: {e}") from None
        if self.migrations.is_newer_than_supported(data):
            return StoredDocument(rel, revision(raw), data, read_only=True)
        migrated_data, migrated = self.migrations.migrate(data)
        return StoredDocument(rel, revision(raw), migrated_data, migrated=migrated)

    def write(self, rel: str, data: Any, expected_rev: str | None) -> str:
        """Write `data`. `expected_rev`: None = must not exist yet; ANY_REV = overwrite.

        Returns the new revision. Raises RevisionConflict if the file on disk doesn't match.
        """
        self._refuse_if_read_only()
        doc = validate_document(data)
        current = self.migrations.current_version(doc["kind"])
        if current is not None and doc["schemaVersion"] != current:
            raise InvalidDocument(f"{doc['kind']} documents must be written at v{current}")
        if self.schemas is not None and (issues := self.schemas.issues(doc)):
            raise InvalidDocument(f"Invalid {doc['kind']} document", issues)
        content = encode_json(doc)
        if len(content) > MAX_DOCUMENT_BYTES:
            raise InvalidDocument("Document is too large")

        full = self._full(rel)
        with self.lock:
            on_disk = self._current_rev(full)
            if expected_rev != ANY_REV and expected_rev != on_disk:
                raise RevisionConflict(rel, on_disk)
            if on_disk is not None:
                self._refuse_if_newer(full)
            if (guard := self.guards.get(rel)) is not None:
                guard(doc, json.loads(full.read_bytes()) if on_disk is not None else None)
            atomic_write_bytes(full, content)
        return revision(content)

    def delete(self, rel: str, expected_rev: str) -> None:
        self._refuse_if_read_only()
        if rel in self.guards:
            raise InvalidDocument(f"{rel} can't be deleted")
        full = self._full(rel)
        with self.lock:
            on_disk = self._current_rev(full)
            if on_disk is None:
                raise NotFound(f"{rel} not found")
            if expected_rev != ANY_REV and expected_rev != on_disk:
                raise RevisionConflict(rel, on_disk)
            full.unlink()

    def list(self, prefix: str = "") -> list[DocumentInfo]:
        """All documents under `prefix` (a folder path, '' for the whole library)."""
        base = long_path(resolve_in(self.root, validate_rel_path(prefix)) if prefix else self.root)
        root = long_path(self.root)
        if not base.is_dir():
            return []
        out = []
        for full in base.rglob("*.json"):
            rel_parts = full.relative_to(root).parts
            if rel_parts[0] in NON_DOCUMENT_DIRS or is_temp_file(full):
                continue
            try:
                stat = full.stat()
            except FileNotFoundError:  # deleted while listing
                continue
            out.append(DocumentInfo(to_rel(self.root, full), stat.st_size, stat.st_mtime))
        out.sort(key=lambda d: d.path)
        return out

    def _refuse_if_newer(self, full: Path) -> None:
        try:
            existing = validate_document(json.loads(full.read_bytes()))
        except (json.JSONDecodeError, InvalidDocument):
            return  # unreadable file: the user chose to overwrite it
        if self.migrations.is_newer_than_supported(existing):
            raise NewerSchema(
                f"{to_rel(self.root, full)} was saved by a newer version of Waystone; "
                "update Waystone to edit it"
            )

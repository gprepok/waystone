"""Schema versioning for documents.

Every document carries `kind` and `schemaVersion`. When the format of a kind changes, bump its
current version and register a migration from the previous one. Documents are migrated in memory
on read and written back in the new format on their next save.

Kinds the server doesn't know (e.g. defined by a system module in the UI) pass through untouched.
"""

from collections.abc import Callable
from typing import Any

Document = dict[str, Any]
Migration = Callable[[Document], Document]


class MigrationRegistry:
    def __init__(self) -> None:
        self._current: dict[str, int] = {}
        self._steps: dict[tuple[str, int], Migration] = {}

    def define(self, kind: str, current_version: int) -> None:
        self._current[kind] = current_version

    def register(self, kind: str, from_version: int) -> Callable[[Migration], Migration]:
        """Decorator: register the migration `kind` from_version -> from_version + 1."""

        def deco(fn: Migration) -> Migration:
            self._steps[(kind, from_version)] = fn
            return fn

        return deco

    def current_version(self, kind: str) -> int | None:
        return self._current.get(kind)

    def is_newer_than_supported(self, doc: Document) -> bool:
        current = self._current.get(doc["kind"])
        return current is not None and doc["schemaVersion"] > current

    def migrate(self, doc: Document) -> tuple[Document, bool]:
        """Upgrade `doc` to its kind's current version. Returns (document, was_migrated)."""
        kind, version = doc["kind"], doc["schemaVersion"]
        current = self._current.get(kind)
        if current is None or version >= current:
            return doc, False
        while version < current:
            step = self._steps.get((kind, version))
            if step is None:
                raise LookupError(
                    f"No migration registered for {kind} v{version} -> v{version + 1}"
                )
            doc = step(dict(doc))
            version += 1
            doc["schemaVersion"] = version
        return doc, True


# Migration steps register here; current versions come from the JSON Schemas (schemas.py).
registry = MigrationRegistry()

"""A library is a folder holding `library.json` plus worlds, packs and assets (PLANNING.md §6.2)."""

from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from .documents import DocumentStore
from .errors import InvalidLibrary, StorageError
from .events import EventLog
from .ids import new_ulid
from .migrations import MigrationRegistry
from .schemas import SchemaSet, core_migrations, core_schemas

LIBRARY_FILE = "library.json"


@dataclass
class Library:
    root: Path
    id: str
    name: str
    documents: DocumentStore
    events: EventLog


def _normalise(path: str | Path) -> Path:
    p = Path(path).expanduser()
    if not p.is_absolute():
        raise InvalidLibrary(f"Library path must be absolute: {path}")
    return p.resolve()


def create_library(
    path: str | Path,
    name: str,
    migrations: MigrationRegistry | None = None,
    schemas: SchemaSet | None = None,
) -> Library:
    migrations, schemas = migrations or core_migrations(), schemas or core_schemas()
    root = _normalise(path)
    name = name.strip()
    if not name:
        raise InvalidLibrary("A library needs a name")
    if root.exists() and (not root.is_dir() or any(root.iterdir())):
        raise InvalidLibrary(f"Folder is not empty: {root}")
    root.mkdir(parents=True, exist_ok=True)
    store = DocumentStore(root, migrations, schemas)
    store.write(
        LIBRARY_FILE,
        {
            "kind": "library",
            "schemaVersion": migrations.current_version("library"),
            "app": "waystone",
            "id": new_ulid(),
            "name": name,
            "createdAt": datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z"),
        },
        expected_rev=None,
    )
    return open_library(root, migrations, schemas)


def open_library(
    path: str | Path,
    migrations: MigrationRegistry | None = None,
    schemas: SchemaSet | None = None,
) -> Library:
    migrations, schemas = migrations or core_migrations(), schemas or core_schemas()
    root = _normalise(path)
    if not (root / LIBRARY_FILE).is_file():
        raise InvalidLibrary(f"Not a Waystone library (no {LIBRARY_FILE}): {root}")
    store = DocumentStore(root, migrations, schemas)
    try:
        info = store.read(LIBRARY_FILE).data
    except StorageError as e:
        raise InvalidLibrary(f"Unreadable {LIBRARY_FILE}: {e}") from None
    if info.get("kind") != "library" or info.get("app") != "waystone":
        raise InvalidLibrary(f"{LIBRARY_FILE} is not a Waystone library file")
    return Library(root, str(info.get("id", "")), str(info.get("name", "")), store, EventLog(root))

"""A library is a folder holding `library.json` plus worlds, packs and assets (PLANNING.md §6.2).

Data safety across app versions (PLANNING.md §6.5): `library.json` records the library-wide
`formatVersion`. An app never writes to a library whose format it doesn't match exactly:
- newer format (written by a newer Waystone): the whole library opens read-only;
- older format: read-only until the DM upgrades it, which snapshots it first (storage/snapshots.py).
"""

from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal

from .. import __version__
from .assets import AssetStore
from .documents import DocumentStore
from .errors import InvalidDocument, InvalidLibrary, StorageError
from .events import EventLog
from .ids import new_ulid
from .migrations import MigrationRegistry
from .schemas import SchemaSet, core_migrations, core_schemas
from .trash import Trash

LIBRARY_FILE = "library.json"

# Library-wide data format written by this app. Bump it whenever any document schemaVersion or
# the folder layout changes, and add an upgrade step, a fixture set and an upgrade test (§6.5).
LIBRARY_FORMAT_VERSION = 1

# player_view: a published player view (PLANNING.md §6.4), only its DM library publishes into it.
ReadOnlyReason = Literal["newer_format", "upgrade_required", "player_view"]

# Owned by the server: the UI may rename a library, but never change these.
_PROTECTED_FIELDS = (
    "kind",
    "app",
    "id",
    "createdAt",
    "formatVersion",
    "formatWrittenBy",
    "playerView",
)


@dataclass
class Library:
    root: Path
    id: str
    name: str
    format_version: int
    documents: DocumentStore
    events: EventLog
    trash: Trash
    assets: AssetStore
    read_only: ReadOnlyReason | None = None
    # {sourceId, publishedAt} when this library is a published player view.
    player_view: dict[str, Any] | None = None


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def _normalise(path: str | Path) -> Path:
    p = Path(path).expanduser()
    if not p.is_absolute():
        raise InvalidLibrary(f"Library path must be absolute: {path}")
    return p.resolve()


def _guard_library_file(new: dict[str, Any], old: dict[str, Any] | None) -> None:
    if old is None:
        return  # creating the library
    changed = [f for f in _PROTECTED_FIELDS if new.get(f) != old.get(f)]
    if changed:
        raise InvalidDocument(f"{LIBRARY_FILE}: {', '.join(changed)} can't be changed")


def write_format(library: Library, version: int) -> None:
    """Record that the library is now in format `version` (the last step of an upgrade).

    The only write allowed to change the server-owned format fields of `library.json`.
    """
    store = library.documents
    stored = store.read(LIBRARY_FILE)
    guard = store.guards.pop(LIBRARY_FILE, None)
    try:
        store.write(
            LIBRARY_FILE,
            {
                **stored.data,
                "formatVersion": version,
                "formatWrittenBy": {"appVersion": __version__, "at": _now()},
            },
            stored.rev,
        )
    finally:
        if guard is not None:
            store.guards[LIBRARY_FILE] = guard


def create_library(
    path: str | Path,
    name: str,
    migrations: MigrationRegistry | None = None,
    schemas: SchemaSet | None = None,
    *,
    player_view: dict[str, Any] | None = None,
) -> Library:
    migrations, schemas = migrations or core_migrations(), schemas or core_schemas()
    root = _normalise(path)
    name = name.strip()
    if not name:
        raise InvalidLibrary("A library needs a name")
    if root.exists() and (not root.is_dir() or any(root.iterdir())):
        raise InvalidLibrary(f"Folder is not empty: {root}")
    root.mkdir(parents=True, exist_ok=True)
    now = _now()
    DocumentStore(root, migrations, schemas).write(
        LIBRARY_FILE,
        {
            "kind": "library",
            "schemaVersion": migrations.current_version("library"),
            "app": "waystone",
            "id": new_ulid(),
            "name": name,
            "createdAt": now,
            "formatVersion": LIBRARY_FORMAT_VERSION,
            "formatWrittenBy": {"appVersion": __version__, "at": now},
            **({"playerView": player_view} if player_view else {}),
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
        stored = store.read(LIBRARY_FILE)
    except StorageError as e:
        raise InvalidLibrary(f"Unreadable {LIBRARY_FILE}: {e}") from None
    info = stored.data
    if info.get("kind") != "library" or info.get("app") != "waystone":
        raise InvalidLibrary(f"{LIBRARY_FILE} is not a Waystone library file")
    fmt = info.get("formatVersion")
    if not isinstance(fmt, int) or isinstance(fmt, bool) or fmt < 1:
        raise InvalidLibrary(f"{LIBRARY_FILE} has no valid formatVersion")

    read_only: ReadOnlyReason | None = None
    if fmt > LIBRARY_FORMAT_VERSION or stored.read_only:
        read_only = "newer_format"
    elif fmt < LIBRARY_FORMAT_VERSION:
        read_only = "upgrade_required"
    player_view = info.get("playerView") if isinstance(info.get("playerView"), dict) else None
    if read_only is None and player_view is not None:
        read_only = "player_view"

    events = EventLog(root)
    store.read_only = events.read_only = read_only
    store.guards[LIBRARY_FILE] = _guard_library_file
    return Library(
        root,
        str(info.get("id", "")),
        str(info.get("name", "")),
        fmt,
        store,
        events,
        Trash(root, store),
        AssetStore(root, store),
        read_only,
        player_view,
    )

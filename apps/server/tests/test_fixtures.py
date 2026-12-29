"""Migration fixtures (PLANNING.md §6.5 "How it's enforced", issue #3).

Every release adds a library in its format under `packages/schema/fixtures/<version>/`
(`pnpm fixtures:add`). For every release's set, this version must:
- open every document, migrate it and validate it, keeping fields it doesn't know (`ext`);
- open the library without writing to it; an older one only after a snapshot, when upgraded.
A released set is frozen: its MANIFEST.sha256 must match its files.
"""

import hashlib
import json
import shutil
import zipfile
from pathlib import Path
from typing import Any

import pytest

from waystone_server import __version__
from waystone_server.resources import schema_dir
from waystone_server.storage import ANY_REV, open_library
from waystone_server.storage import library as library_module
from waystone_server.storage.events import EventLog
from waystone_server.storage.paths import NON_DOCUMENT_DIRS
from waystone_server.storage.schemas import core_migrations, core_schemas
from waystone_server.storage.snapshots import MANIFEST, SnapshotStore, upgrade_library

FIXTURES = schema_dir().parent / "fixtures"
SETS = sorted(p for p in FIXTURES.iterdir() if p.is_dir()) if FIXTURES.is_dir() else []
UNKNOWN = {"keepMe": [1, "two", {"nested": True}], "note": "unknown to Waystone"}


def set_id(path: Path) -> str:
    return path.name


def files(root: Path) -> dict[str, bytes]:
    return {
        p.relative_to(root).as_posix(): p.read_bytes()
        for p in root.rglob("*")
        if p.is_file() and p.relative_to(root).parts[0] != ".waystone"
    }


def documents(library: Path) -> list[str]:
    return sorted(
        p.relative_to(library).as_posix()
        for p in library.rglob("*.json")
        if p.relative_to(library).parts[0] not in NON_DOCUMENT_DIRS
    )


@pytest.fixture(params=SETS, ids=set_id)
def fixture_set(request: pytest.FixtureRequest) -> Path:
    return request.param


def test_this_version_has_fixtures() -> None:
    """A release adds its own set (release checklist): `pnpm fixtures:add <demo library>`."""
    assert (FIXTURES / __version__ / "library" / "library.json").is_file(), (
        f"No fixtures for Waystone {__version__}: run `pnpm fixtures:add <library>`"
    )


def test_a_released_set_is_never_changed(fixture_set: Path) -> None:
    listed = {}
    for line in (fixture_set / "MANIFEST.sha256").read_text(encoding="utf-8").splitlines():
        digest, rel = line.split("  ", 1)
        listed[rel] = digest
    actual = {
        p.relative_to(fixture_set).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
        for p in (fixture_set / "library").rglob("*")
        if p.is_file()
    }
    assert actual == listed, "a released fixture set changed: add a new version's set instead"


def test_every_kind_of_document_is_there(fixture_set: Path) -> None:
    """A set covers each kind that exists in its release, so each one's migrations are tested."""
    library = fixture_set / "library"
    kinds = {json.loads((library / rel).read_bytes()).get("kind") for rel in documents(library)}
    for kind in ("world", "campaign", "character", "player", "npc", "location", "faction", "lore"):
        assert kind in kinds, kind
    for kind in (
        "quest",
        "encounter",
        "session",
        "map",
        "dnd5e.spell",
        "dnd5e.class",
        "dnd5e.monster",
    ):
        assert kind in kinds, kind


def test_every_document_opens_migrates_and_validates(fixture_set: Path, tmp_path: Path) -> None:
    root = tmp_path / "lib"
    shutil.copytree(fixture_set / "library", root)
    lib = open_library(root)
    schemas, migrations = core_schemas(), core_migrations()
    marked = 0
    for rel in documents(root):
        stored = lib.documents.read(rel)
        # A past release's document is never "newer" than this version.
        assert not stored.read_only, rel
        assert schemas.issues(stored.data) == [], rel
        # Migrating again changes nothing.
        again, changed = migrations.migrate(stored.data)
        assert not changed and again == stored.data, rel
        # Fields no Waystone knows come through untouched.
        if "fixtures" in stored.data.get("ext", {}):
            assert stored.data["ext"]["fixtures"] == UNKNOWN, rel
            marked += 1
    assert marked >= 15, "the set should carry unknown fields in most kinds"


def test_event_logs_still_read(fixture_set: Path) -> None:
    library = fixture_set / "library"
    streams = {
        p.parent.parent.relative_to(library).as_posix() for p in library.rglob("events/*.jsonl")
    }
    assert streams, "the set should have an event log"
    log = EventLog(library)
    for stream in streams:
        events = log.read(stream, limit=100_000)
        assert events and all({"id", "ts", "type", "schemaVersion"} <= set(e) for e in events), (
            stream
        )


def test_opening_a_past_library_writes_nothing_until_the_first_save(
    fixture_set: Path, tmp_path: Path
) -> None:
    root = tmp_path / "lib"
    shutil.copytree(fixture_set / "library", root)
    before = files(root)
    lib = open_library(root)
    for rel in documents(root):
        lib.documents.read(rel)
    assert files(root) == before

    info: dict[str, Any] = json.loads((root / "library.json").read_bytes())
    if info["formatVersion"] < library_module.LIBRARY_FORMAT_VERSION:
        assert lib.read_only == "upgrade_required"
        return
    # This version's own format: editable, and a save changes only the document saved.
    assert lib.read_only is None
    rel = next(
        r for r in documents(root) if json.loads((root / r).read_bytes()).get("kind") == "npc"
    )
    stored = lib.documents.read(rel)
    lib.documents.write(rel, {**stored.data, "summary": "Saved by the upgrade test"}, ANY_REV)
    after = files(root)
    assert {k for k in after if after[k] != before.get(k)} == {rel}


def test_an_older_library_upgrades_from_a_snapshot(
    fixture_set: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The next format's upgrade, tried on every past set (format + 1 when it's this version's)."""
    root = tmp_path / "lib"
    shutil.copytree(fixture_set / "library", root)
    fmt = json.loads((root / "library.json").read_bytes())["formatVersion"]
    target = max(library_module.LIBRARY_FORMAT_VERSION, fmt + 1)
    monkeypatch.setattr(library_module, "LIBRARY_FORMAT_VERSION", target)
    before = files(root)

    old = open_library(root)
    assert old.read_only == "upgrade_required"
    store = SnapshotStore(tmp_path / "snapshots")
    snap = upgrade_library(old, store, target)

    # The snapshot is the library exactly as the older version left it.
    with zipfile.ZipFile(store.folder / old.id / snap.id) as z:
        assert {n: z.read(n) for n in z.namelist() if n != MANIFEST} == before
    upgraded = open_library(root)
    assert upgraded.read_only is None and upgraded.format_version == target
    schemas = core_schemas()
    for rel in documents(root):
        stored = upgraded.documents.read(rel)
        assert not stored.migrated, rel  # everything is in the current format now
        assert schemas.issues(stored.data) == [], rel

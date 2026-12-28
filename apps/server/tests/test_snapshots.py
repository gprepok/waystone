"""Snapshots before upgrading, and restoring them (PLANNING.md §6.5 rule 3, issue #1)."""

import json
import shutil
import zipfile
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from waystone_server.app import create_app
from waystone_server.settings import Settings
from waystone_server.storage import ANY_REV, Library, create_library, open_library
from waystone_server.storage import library as library_module
from waystone_server.storage import snapshots as snapshots_module
from waystone_server.storage.errors import NotFound
from waystone_server.storage.migrations import MigrationRegistry
from waystone_server.storage.schemas import core_migrations, core_schemas
from waystone_server.storage.snapshots import (
    MANIFEST,
    SnapshotFailed,
    SnapshotStore,
    UpgradeRefused,
    upgrade_library,
)

NOTE_V1 = {"kind": "note", "schemaVersion": 1, "name": "Mira"}  # a kind without a schema


def files(root: Path) -> dict[str, bytes]:
    """The library's files as a snapshot holds them (without the regenerable cache)."""
    return {
        p.relative_to(root).as_posix(): p.read_bytes()
        for p in root.rglob("*")
        if p.is_file() and p.relative_to(root).parts[0] != ".waystone"
    }


def zipped(path: Path) -> dict[str, bytes]:
    with zipfile.ZipFile(path) as z:
        return {n: z.read(n) for n in z.namelist() if n != MANIFEST}


def notes_v2() -> MigrationRegistry:
    """The core migrations, plus notes that moved from v1 to v2 (a future schema change)."""
    reg = MigrationRegistry()
    reg.define("library", core_migrations().current_version("library") or 1)
    reg.define("note", 2)

    @reg.register("note", 1)
    def _(doc: dict[str, Any]) -> dict[str, Any]:
        return {**doc, "schemaVersion": 2, "title": doc["name"]}

    return reg


@pytest.fixture
def lib(tmp_path: Path) -> Library:
    lib = create_library(tmp_path / "lib", "Shores")
    lib.documents.write("worlds/w/npcs/a.json", NOTE_V1, expected_rev=None)
    lib.documents.write("worlds/w/npcs/b.json", {**NOTE_V1, "name": "Vex"}, expected_rev=None)
    lib.events.append("worlds/w/campaigns/c", "dice.roll", {"result": 20})
    (lib.root / "worlds/w/assets").mkdir(parents=True)
    (lib.root / "worlds/w/assets/01ARYZ6S41041061050R3GG28P.png").write_bytes(b"\x89PNG fake")
    (lib.root / ".trash/x").mkdir(parents=True)
    (lib.root / ".trash/x/old.json").write_text("{}", encoding="utf-8")
    (lib.root / ".waystone/assets").mkdir(parents=True)
    (lib.root / ".waystone/assets/cache.webp").write_bytes(b"regenerable")
    return lib


@pytest.fixture
def store(tmp_path: Path) -> SnapshotStore:
    return SnapshotStore(tmp_path / "snapshots")


def test_a_snapshot_holds_the_whole_library_and_changes_nothing(
    lib: Library, store: SnapshotStore
) -> None:
    before = files(lib.root)
    snap = store.take(lib, "manual")
    assert files(lib.root) == before
    # Everything (events, pictures, the trash), except the cache that's rebuilt anyway.
    assert zipped(store.folder / lib.id / snap.id) == before
    assert snap.files == len(before) and snap.reason == "manual" and snap.library_id == lib.id
    assert snap.format_version == library_module.LIBRARY_FORMAT_VERSION
    # Outside the library: OneDrive mustn't sync (and duplicate) backups.
    assert not (store.folder / lib.id / snap.id).is_relative_to(lib.root)


def test_snapshots_are_listed_newest_first_and_can_be_deleted(
    lib: Library, store: SnapshotStore
) -> None:
    first = store.take(lib, "manual")
    second = store.take(lib, "manual")
    assert [s.id for s in store.list(lib.id)] == [second.id, first.id]
    store.delete(lib.id, first.id)
    assert [s.id for s in store.list(lib.id)] == [second.id]
    with pytest.raises(NotFound):
        store.delete(lib.id, first.id)
    with pytest.raises(NotFound):
        store.delete(lib.id, "../../settings.json")


def test_an_older_library_is_snapshotted_before_it_is_upgraded(
    lib: Library, store: SnapshotStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    # A future Waystone (format 2, notes now v2) opens this format-1 library.
    monkeypatch.setattr(library_module, "LIBRARY_FORMAT_VERSION", 2)
    old = open_library(lib.root, notes_v2(), core_schemas())
    assert old.read_only == "upgrade_required"
    before = files(lib.root)

    snap = upgrade_library(old, store, 2)

    # The snapshot is the library exactly as it was, before anything was written.
    assert snap.reason == "before-upgrade" and snap.format_version == 1
    assert zipped(store.folder / lib.id / snap.id) == before
    # Then every document is in the new format, and the library says so.
    assert json.loads((lib.root / "worlds/w/npcs/a.json").read_bytes()) == {
        **NOTE_V1,
        "schemaVersion": 2,
        "title": "Mira",
    }
    info = json.loads((lib.root / "library.json").read_bytes())
    assert info["formatVersion"] == 2 and info["id"] == lib.id
    upgraded = open_library(lib.root, notes_v2(), core_schemas())
    assert upgraded.read_only is None
    # Events, pictures and the trash are as they were.
    after = files(lib.root)
    for rel in before:
        if not rel.startswith(("worlds/w/npcs/", "library.json")):
            assert after[rel] == before[rel], rel


def test_only_a_library_needing_it_is_upgraded(lib: Library, store: SnapshotStore) -> None:
    with pytest.raises(UpgradeRefused):
        upgrade_library(open_library(lib.root), store, library_module.LIBRARY_FORMAT_VERSION)
    assert store.list(lib.id) == []


def test_an_upgrade_that_fails_leaves_the_library_needing_one(
    lib: Library, store: SnapshotStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(library_module, "LIBRARY_FORMAT_VERSION", 2)

    def broken(_: Library) -> None:
        raise OSError("disk full")

    monkeypatch.setitem(snapshots_module.UPGRADE_STEPS, 1, broken)
    old = open_library(lib.root, notes_v2(), core_schemas())
    with pytest.raises(OSError):
        upgrade_library(old, store, 2)
    # The snapshot was taken, the library still reads as format 1, and nothing more can be written.
    assert len(store.list(lib.id)) == 1
    again = open_library(lib.root, notes_v2(), core_schemas())
    assert again.read_only == "upgrade_required"
    assert old.documents.read_only == "upgrade_required"


def test_restoring_puts_the_library_back_and_can_itself_be_undone(
    lib: Library, store: SnapshotStore
) -> None:
    original = files(lib.root)
    snap = store.take(lib, "manual")
    # Then the library changes: an edit, a new document, a deleted one.
    lib.documents.write("worlds/w/npcs/a.json", {**NOTE_V1, "name": "Mira the Bold"}, ANY_REV)
    lib.documents.write("worlds/w/npcs/c.json", {**NOTE_V1, "name": "New"}, expected_rev=None)
    lib.documents.delete("worlds/w/npcs/b.json", ANY_REV)
    changed = files(lib.root)

    before = store.restore(lib, snap.id)

    assert files(lib.root) == original
    assert not (lib.root / "worlds/w/npcs/c.json").exists()
    assert (lib.root / ".waystone/assets/cache.webp").exists()  # the cache is left alone
    # The library as it was just before the restore is kept: restoring that undoes it.
    assert (
        before.reason == "before-restore" and zipped(store.folder / lib.id / before.id) == changed
    )
    store.restore(lib, before.id)
    assert files(lib.root) == changed


def _forge(store: SnapshotStore, library_id: str, members: dict[str, bytes]) -> str:
    name = "20261228T120000000Z-manual.zip"
    folder = store.folder / library_id
    folder.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(folder / name, "w") as z:
        z.writestr(MANIFEST, json.dumps({"libraryId": library_id, "reason": "manual"}))
        for rel, data in members.items():
            z.writestr(rel, data)
    return name


def test_a_snapshot_never_writes_outside_the_library(
    lib: Library, store: SnapshotStore, tmp_path: Path
) -> None:
    library_file = (lib.root / "library.json").read_bytes()
    before = files(lib.root)
    for evil in ("../escaped.json", "/abs.json", "C:/Windows/evil.json", ".waystone/x"):
        name = _forge(store, lib.id, {"library.json": library_file, evil: b"{}"})
        with pytest.raises(SnapshotFailed):
            store.restore(lib, name)
    assert files(lib.root) == before
    assert not (tmp_path / "escaped.json").exists()


def test_a_snapshot_of_another_library_is_refused(
    lib: Library, store: SnapshotStore, tmp_path: Path
) -> None:
    other = create_library(tmp_path / "other", "Other")
    snap = store.take(other, "manual")
    (store.folder / lib.id).mkdir(parents=True)
    shutil.copy(store.folder / other.id / snap.id, store.folder / lib.id / snap.id)
    before = files(lib.root)
    with pytest.raises(SnapshotFailed):
        store.restore(lib, snap.id)
    assert files(lib.root) == before


def test_the_api_upgrades_lists_and_restores(
    lib: Library, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = Settings(tmp_path / "config")
    with TestClient(
        base_url="http://127.0.0.1", app=create_app(settings=settings, reopen_last=False)
    ) as c:
        assert c.post("/api/library/open", json={"path": str(lib.root)}).status_code == 200
        # Nothing to upgrade yet.
        assert c.post("/api/library/upgrade").status_code == 409
        manual = c.post("/api/snapshots")
        assert manual.status_code == 201 and manual.json()["reason"] == "manual"

        # A future Waystone: the library opens read-only until the DM upgrades it.
        monkeypatch.setattr(library_module, "LIBRARY_FORMAT_VERSION", 2)
        assert (
            c.post("/api/library/open", json={"path": str(lib.root)}).json()["readOnly"]
            == "upgrade_required"
        )
        res = c.post("/api/library/upgrade")
        assert res.status_code == 200, res.text
        assert (
            res.json()["library"]["readOnly"] is None
            and res.json()["library"]["formatVersion"] == 2
        )
        assert res.json()["snapshot"]["reason"] == "before-upgrade"

        listing = c.get("/api/snapshots").json()
        assert listing["folder"] == str(settings.snapshots)
        assert [s["reason"] for s in listing["snapshots"]] == ["before-upgrade", "manual"]

        # Restoring the snapshot from before the upgrade: format 1 again, so read-only again.
        restored = c.post(f"/api/snapshots/{res.json()['snapshot']['id']}/restore")
        assert restored.status_code == 200, restored.text
        assert restored.json()["library"]["readOnly"] == "upgrade_required"
        assert restored.json()["before"]["reason"] == "before-restore"
        assert c.delete(f"/api/snapshots/{manual.json()['id']}").status_code == 204
        assert c.post("/api/snapshots/20990101T000000000Z-manual.zip/restore").status_code == 404

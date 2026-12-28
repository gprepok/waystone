"""Data safety across app versions (PLANNING.md §6.5): library format version, read-only."""

import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from waystone_server import __version__
from waystone_server.app import create_app
from waystone_server.settings import Settings
from waystone_server.storage import ANY_REV, create_library, open_library
from waystone_server.storage import library as library_module
from waystone_server.storage.errors import InvalidDocument, InvalidLibrary, LibraryReadOnly

NPC = {"kind": "note", "schemaVersion": 1, "name": "Mira"}  # a kind without a schema


def snapshot(root: Path) -> dict[str, bytes]:
    return {p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob("*") if p.is_file()}


def edit_library_file(root: Path, **changes: object) -> None:
    path = root / "library.json"
    data = json.loads(path.read_text("utf-8"))
    data.update(changes)
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


@pytest.fixture
def root(tmp_path: Path) -> Path:
    lib = create_library(tmp_path / "lib", "Shores")
    lib.documents.write("worlds/w/npcs/a.json", NPC, expected_rev=None)
    lib.events.append("worlds/w/campaigns/c", "dice.roll", {"result": 20})
    return lib.root


def test_new_library_records_format_and_app_version(root: Path) -> None:
    info = json.loads((root / "library.json").read_text("utf-8"))
    assert info["formatVersion"] == library_module.LIBRARY_FORMAT_VERSION
    assert info["formatWrittenBy"]["appVersion"] == __version__
    lib = open_library(root)
    assert lib.read_only is None and lib.format_version == library_module.LIBRARY_FORMAT_VERSION


def test_opening_a_library_never_writes(root: Path) -> None:
    before = snapshot(root)
    open_library(root)
    assert snapshot(root) == before


def assert_fully_read_only(root: Path, reason: str) -> None:
    lib = open_library(root)
    assert lib.read_only == reason
    before = snapshot(root)

    # Reading still works...
    assert lib.documents.read("worlds/w/npcs/a.json").data == NPC
    assert len(lib.events.read("worlds/w/campaigns/c")) == 1
    # ...but nothing can be changed, not even with "last save wins".
    with pytest.raises(LibraryReadOnly):
        lib.documents.write("worlds/w/npcs/a.json", {**NPC, "name": "X"}, expected_rev=ANY_REV)
    with pytest.raises(LibraryReadOnly):
        lib.documents.write("worlds/w/npcs/new.json", NPC, expected_rev=None)
    with pytest.raises(LibraryReadOnly):
        lib.documents.delete("worlds/w/npcs/a.json", expected_rev=ANY_REV)
    with pytest.raises(LibraryReadOnly):
        lib.events.append("worlds/w/campaigns/c", "dice.roll")
    assert snapshot(root) == before


def test_library_from_a_newer_app_is_read_only(root: Path) -> None:
    edit_library_file(root, formatVersion=library_module.LIBRARY_FORMAT_VERSION + 1)
    assert_fully_read_only(root, "newer_format")


def test_library_file_with_newer_schema_is_read_only(root: Path) -> None:
    edit_library_file(root, schemaVersion=99)
    assert_fully_read_only(root, "newer_format")


def test_older_library_stays_read_only_until_the_dm_upgrades_it(
    root: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Simulate a future app (format 2) opening this format-1 library. Opening never writes:
    # it stays read-only until the DM upgrades it, which snapshots it first (test_snapshots.py).
    monkeypatch.setattr(library_module, "LIBRARY_FORMAT_VERSION", 2)
    assert_fully_read_only(root, "upgrade_required")


@pytest.mark.parametrize("bad", [None, 0, "1", True, 1.5])
def test_missing_or_invalid_format_version_is_refused(root: Path, bad: object) -> None:
    edit_library_file(root, formatVersion=bad)
    with pytest.raises(InvalidLibrary):
        open_library(root)


def test_library_can_be_renamed_but_server_owned_fields_are_protected(root: Path) -> None:
    lib = open_library(root)
    doc = lib.documents.read("library.json")
    rev = lib.documents.write("library.json", {**doc.data, "name": "New name"}, doc.rev)
    assert open_library(root).name == "New name"

    for field, value in [
        ("formatVersion", 2),
        ("formatWrittenBy", {"appVersion": "9.9.9", "at": "2030-01-01T00:00:00Z"}),
        ("id", "01MAT744PTQMYV53X5KB9X7ASP"),
        ("createdAt", "2000-01-01T00:00:00Z"),
    ]:
        current = lib.documents.read("library.json")
        with pytest.raises(InvalidDocument):
            lib.documents.write("library.json", {**current.data, field: value}, rev)

    with pytest.raises(InvalidDocument):
        lib.documents.delete("library.json", expected_rev=ANY_REV)
    assert (root / "library.json").is_file()


# --- API ---------------------------------------------------------------------------------------


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    with TestClient(
        base_url="http://127.0.0.1", app=create_app(settings=Settings(tmp_path / "config"))
    ) as c:
        yield c


def test_api_reports_and_enforces_read_only(client: TestClient, root: Path) -> None:
    edit_library_file(root, formatVersion=library_module.LIBRARY_FORMAT_VERSION + 1)
    opened = client.post("/api/library/open", json={"path": str(root)}).json()
    assert opened["readOnly"] == "newer_format"
    assert opened["formatVersion"] == opened["supportedFormatVersion"] + 1

    res = client.put("/api/docs/worlds/w/npcs/a.json", json={"data": NPC, "expectedRev": "*"})
    assert res.status_code == 409
    assert res.json()["error"] == "library_read_only" and res.json()["reason"] == "newer_format"
    res = client.post("/api/events", json={"stream": "worlds/w/campaigns/c", "type": "x"})
    assert res.status_code == 409


def test_api_writable_library(client: TestClient, tmp_path: Path) -> None:
    created = client.post(
        "/api/library/create", json={"path": str(tmp_path / "new"), "name": "New"}
    ).json()
    assert created["readOnly"] is None
    assert created["formatVersion"] == created["supportedFormatVersion"]

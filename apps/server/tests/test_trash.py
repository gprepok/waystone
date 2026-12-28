import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from watchfiles import Change

from waystone_server.app import create_app
from waystone_server.settings import Settings
from waystone_server.storage import Library, create_library, open_library
from waystone_server.storage.errors import (
    InvalidDocument,
    LibraryReadOnly,
    NotFound,
    RevisionConflict,
)
from waystone_server.storage.ids import new_ulid
from waystone_server.storage.trash import RestoreConflict
from waystone_server.storage.watcher import describe_change

NOTE = {"kind": "note", "schemaVersion": 1, "name": "Rumours"}
WORLD = f"worlds/sunken-{new_ulid()}"
CAMPAIGN = f"{WORLD}/campaigns/crown-{new_ulid()}"


@pytest.fixture
def library(tmp_path: Path) -> Library:
    lib = create_library(tmp_path / "lib", "Test")
    docs = lib.documents
    docs.write(f"{WORLD}/world.json", {"kind": "w", "schemaVersion": 1, "name": "Sunken"}, None)
    campaign = {"kind": "c", "schemaVersion": 1, "name": "Crown"}
    docs.write(f"{CAMPAIGN}/campaign.json", campaign, None)
    docs.write(f"{WORLD}/notes/rumours.json", NOTE, None)
    lib.events.append(CAMPAIGN, "roll", {"total": 20})
    return lib


def paths(library: Library) -> list[str]:
    return [d.path for d in library.documents.list()]


def test_deleting_a_document_moves_it_to_the_trash_and_restore_brings_it_back(
    library: Library,
) -> None:
    rel = f"{WORLD}/notes/rumours.json"
    rev = library.documents.read(rel).rev
    result = library.trash.put(rel, rev)
    assert result.documents == [rel]
    assert rel not in paths(library)

    [item] = library.trash.list()
    assert item["name"] == "Rumours" and item["documentKind"] == "note"
    assert item["path"] == rel and not item["isFolder"] and item["documentCount"] == 1

    restored = library.trash.restore(item["id"])
    assert restored.documents == [rel] and restored.revs[rel] == rev
    assert library.documents.read(rel).data == NOTE
    assert library.trash.list() == []


def test_deleting_a_world_takes_its_whole_folder(library: Library) -> None:
    result = library.trash.put(f"{WORLD}/world.json", folder=True)
    assert sorted(result.documents) == sorted(
        [f"{WORLD}/world.json", f"{CAMPAIGN}/campaign.json", f"{WORLD}/notes/rumours.json"]
    )
    assert paths(library) == ["library.json"]
    [item] = library.trash.list()
    assert item["path"] == WORLD and item["isFolder"] and item["name"] == "Sunken"

    library.trash.restore(item["id"])
    assert len(paths(library)) == 4
    # Everything inside comes back too, including the campaign's event log.
    assert [e["type"] for e in library.events.read(CAMPAIGN)] == ["roll"]


def test_trash_is_never_listed_as_documents_or_watched(library: Library) -> None:
    library.trash.put(f"{CAMPAIGN}/campaign.json", folder=True)
    assert all(not p.startswith(".trash") for p in paths(library))
    trashed = next((library.root / ".trash").rglob("campaign.json"))
    assert describe_change(library.root, Change.added, trashed) is None


def test_stale_revision_deletes_nothing(library: Library) -> None:
    rel = f"{WORLD}/world.json"
    with pytest.raises(RevisionConflict):
        library.trash.put(rel, "not-the-current-rev", folder=True)
    assert rel in paths(library)
    assert library.trash.list() == []


def test_refuses_the_library_file_and_the_library_folder(library: Library) -> None:
    with pytest.raises(InvalidDocument):
        library.trash.put("library.json")
    library.documents.write("loose.json", NOTE, None)
    with pytest.raises(InvalidDocument):
        library.trash.put("loose.json", folder=True)
    with pytest.raises(NotFound):
        library.trash.put("worlds/missing.json")


def test_restore_never_overwrites(library: Library) -> None:
    rel = f"{WORLD}/notes/rumours.json"
    library.trash.put(rel)
    library.documents.write(rel, {**NOTE, "name": "New rumours"}, None)
    [item] = library.trash.list()
    with pytest.raises(RestoreConflict):
        library.trash.restore(item["id"])
    assert library.documents.read(rel).data["name"] == "New rumours"
    assert len(library.trash.list()) == 1  # still recoverable


def test_purge_and_empty(library: Library) -> None:
    library.trash.put(f"{WORLD}/notes/rumours.json")
    library.trash.put(f"{CAMPAIGN}/campaign.json", folder=True)
    first, second = library.trash.list()
    library.trash.purge(first["id"])
    assert [i["id"] for i in library.trash.list()] == [second["id"]]
    with pytest.raises(NotFound):
        library.trash.restore(first["id"])
    assert library.trash.empty() == 1
    assert library.trash.list() == []


def test_interrupted_delete_is_hidden(library: Library) -> None:
    item_dir = library.root / ".trash" / new_ulid()
    (item_dir / "files").mkdir(parents=True)
    (item_dir / "item.json").write_text(json.dumps({"id": item_dir.name, "path": "worlds/x"}))
    assert library.trash.list() == []


def test_read_only_library_refuses(library: Library) -> None:
    library.trash.put(f"{WORLD}/notes/rumours.json")
    info = json.loads((library.root / "library.json").read_text("utf-8"))
    (library.root / "library.json").write_text(json.dumps({**info, "formatVersion": 99}), "utf-8")
    reopened = open_library(library.root)
    [item] = reopened.trash.list()
    for action in (
        lambda: reopened.trash.put(f"{WORLD}/world.json"),
        lambda: reopened.trash.restore(item["id"]),
        lambda: reopened.trash.purge(item["id"]),
    ):
        with pytest.raises(LibraryReadOnly):
            action()


# --- API -----------------------------------------------------------------------------------------


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    with TestClient(
        base_url="http://127.0.0.1", app=create_app(settings=Settings(tmp_path / "config"))
    ) as c:
        res = c.post("/api/library/create", json={"path": str(tmp_path / "api"), "name": "T"})
        assert res.status_code == 200, res.text
        yield c


def put(client: TestClient, path: str, data: dict[str, object]) -> str:
    res = client.put(f"/api/docs/{path}", json={"data": data, "expectedRev": None})
    assert res.status_code == 200, res.text
    return res.json()["rev"]


def test_api_delete_is_recoverable(client: TestClient) -> None:
    rev = put(client, "npcs/mira.json", NOTE)
    assert client.delete(f"/api/docs/npcs/mira.json?expectedRev={rev}").status_code == 204
    assert client.get("/api/docs/npcs/mira.json").status_code == 404
    [item] = client.get("/api/trash").json()
    assert client.post(f"/api/trash/{item['id']}/restore").status_code == 200
    assert client.get("/api/docs/npcs/mira.json").json()["rev"] == rev


def test_api_trash_folder_purge_and_empty(client: TestClient) -> None:
    rev = put(client, f"{WORLD}/world.json", {**NOTE, "kind": "w"})
    put(client, f"{CAMPAIGN}/campaign.json", NOTE)
    res = client.post("/api/trash", json={"document": f"{WORLD}/world.json", "expectedRev": "x"})
    assert res.status_code == 412
    body = {"document": f"{WORLD}/world.json", "expectedRev": rev, "folder": True}
    res = client.post("/api/trash", json=body)
    assert res.status_code == 201 and res.json()["documentCount"] == 2
    assert client.get("/api/docs", params={"prefix": "worlds"}).json() == []

    item_id = res.json()["id"]
    assert client.delete(f"/api/trash/{item_id}").status_code == 204
    assert client.delete(f"/api/trash/{item_id}").status_code == 404
    put(client, "npcs/mira.json", NOTE)
    client.delete("/api/docs/npcs/mira.json")
    assert client.delete("/api/trash").status_code == 204
    assert client.get("/api/trash").json() == []

import asyncio
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from watchfiles import Change

from waystone_server.app import create_app
from waystone_server.settings import Settings
from waystone_server.storage import ChangeHub
from waystone_server.storage.watcher import describe_change, settle, watch_library

NPC = {"kind": "note", "schemaVersion": 1, "name": "Mira"}  # a kind without a schema


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    with TestClient(
        base_url="http://127.0.0.1", app=create_app(settings=Settings(tmp_path / "config"))
    ) as c:
        yield c


@pytest.fixture
def library(client: TestClient, tmp_path: Path) -> Path:
    root = tmp_path / "lib"
    res = client.post("/api/library/create", json={"path": str(root), "name": "Test"})
    assert res.status_code == 200, res.text
    return root


def test_no_library_open(client: TestClient) -> None:
    assert client.get("/api/library").json() == {"open": False, "library": None}
    res = client.get("/api/docs")
    assert res.status_code == 409 and res.json()["error"] == "no_library_open"


def test_create_open_close_and_recent(client: TestClient, library: Path) -> None:
    current = client.get("/api/library").json()
    assert current["open"] and current["library"]["name"] == "Test"

    assert client.post("/api/library/close").status_code == 204
    assert not client.get("/api/library").json()["open"]

    res = client.post("/api/library/open", json={"path": str(library)})
    assert res.status_code == 200 and res.json()["name"] == "Test"
    assert client.get("/api/library/recent").json() == [{"path": str(library), "name": "Test"}]


def test_open_invalid_library(client: TestClient, tmp_path: Path) -> None:
    res = client.post("/api/library/open", json={"path": str(tmp_path)})
    assert res.status_code == 400 and res.json()["error"] == "invalid_library"


def test_document_lifecycle_with_conflict(client: TestClient, library: Path) -> None:
    url = "/api/docs/worlds/w/npcs/a.json"
    created = client.put(url, json={"data": NPC, "expectedRev": None})
    assert created.status_code == 200
    rev = created.json()["rev"]

    got = client.get(url)
    assert got.json() == {
        "path": "worlds/w/npcs/a.json",
        "rev": rev,
        "data": NPC,
        "migrated": False,
        "readOnly": False,
    }
    assert got.headers["etag"] == f'"{rev}"'

    # File changes on disk behind our back.
    (library / "worlds/w/npcs/a.json").write_text('{"kind":"note","schemaVersion":1}', "utf-8")
    stale = client.put(url, json={"data": NPC, "expectedRev": rev})
    assert stale.status_code == 412
    assert stale.json()["error"] == "revision_conflict" and stale.json()["currentRev"]

    forced = client.put(url, json={"data": NPC, "expectedRev": "*"})
    assert forced.status_code == 200

    listed = client.get("/api/docs", params={"prefix": "worlds"}).json()
    assert [d["path"] for d in listed] == ["worlds/w/npcs/a.json"]

    assert client.delete(url, params={"expectedRev": forced.json()["rev"]}).status_code == 204
    assert client.get(url).status_code == 404


def test_bad_paths_are_rejected(client: TestClient, library: Path) -> None:
    res = client.put("/api/docs/..%2Fescape.json", json={"data": NPC, "expectedRev": None})
    assert res.status_code == 400 and res.json()["error"] == "invalid_path"
    assert not (library.parent / "escape.json").exists()


def test_file_system_errors_are_reported_as_json(
    client: TestClient, library: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def disk_full(*_: object) -> None:
        raise OSError(28, "No space left on device")

    monkeypatch.setattr("waystone_server.storage.documents.atomic_write_bytes", disk_full)
    res = client.put("/api/docs/npcs/mira.json", json={"data": NPC, "expectedRev": None})
    assert res.status_code == 500
    assert res.json() == {
        "error": "storage_error",
        "message": "Couldn't access the file: No space left on device",
    }


def test_conflicts_endpoint(client: TestClient, library: Path) -> None:
    (library / "library-LAPTOP.json").write_text("{}", encoding="utf-8")
    assert client.get("/api/conflicts").json() == [
        {"path": "library-LAPTOP.json", "original": "library.json"}
    ]


def test_events_endpoints(client: TestClient, library: Path) -> None:
    stream = "worlds/w/campaigns/c"
    first = client.post("/api/events", json={"stream": stream, "type": "dice.roll"})
    assert first.status_code == 201
    client.post("/api/events", json={"stream": stream, "type": "level.up", "data": {"to": 2}})

    all_events = client.get("/api/events", params={"stream": stream}).json()
    assert [e["type"] for e in all_events] == ["dice.roll", "level.up"]
    rolls = client.get("/api/events", params={"stream": stream, "type": "dice.roll"}).json()
    assert len(rolls) == 1
    later = client.get("/api/events", params={"stream": stream, "after": first.json()["id"]})
    assert [e["type"] for e in later.json()] == ["level.up"]


# --- watcher -----------------------------------------------------------------------------------


def test_describe_change_filters_and_flags_conflicts(tmp_path: Path) -> None:
    (tmp_path / "library.json").write_text("{}", encoding="utf-8")
    (tmp_path / "library-PC.json").write_text("{}", encoding="utf-8")
    (tmp_path / ".waystone").mkdir()

    added = describe_change(tmp_path, Change.added, tmp_path / "library-PC.json")
    assert added and added["conflictWith"] == "library.json" and added["rev"]
    deleted = describe_change(tmp_path, Change.deleted, tmp_path / "gone.json")
    assert deleted == {"type": "deleted", "path": "gone.json"}
    assert describe_change(tmp_path, Change.added, tmp_path / ".waystone" / "x.json") is None
    assert describe_change(tmp_path, Change.added, tmp_path / ".a.json.1.tmp") is None
    assert describe_change(tmp_path, Change.added, tmp_path / "image.png") is None


def test_a_replaced_file_is_reported_as_changed_not_deleted(tmp_path: Path) -> None:
    # An atomic save on Windows reports the file as added *and* deleted, in no fixed order.
    (tmp_path / "npc.json").write_text("{}", encoding="utf-8")
    saved, gone = str(tmp_path / "npc.json"), str(tmp_path / "gone.json")
    temp = str(tmp_path / ".npc.json.1.tmp")
    batch = {
        (Change.added, temp),
        (Change.deleted, temp),
        (Change.added, saved),
        (Change.deleted, saved),
        (Change.deleted, gone),
    }
    assert settle(batch) == [
        (Change.deleted, tmp_path / ".npc.json.1.tmp"),
        (Change.deleted, tmp_path / "gone.json"),
        (Change.modified, tmp_path / "npc.json"),
    ]
    assert settle({(Change.added, saved)}) == [(Change.added, tmp_path / "npc.json")]


def test_watcher_reports_a_saved_document_as_still_there(tmp_path: Path) -> None:
    from waystone_server.storage.atomic import atomic_write_bytes

    (tmp_path / "npc.json").write_text("{}", encoding="utf-8")

    async def scenario() -> list[dict]:
        hub, stop = ChangeHub(), asyncio.Event()
        async with hub.subscribe() as queue:
            task = asyncio.create_task(watch_library(tmp_path, hub, stop))
            await asyncio.sleep(0.5)  # let the OS watcher start
            atomic_write_bytes(tmp_path / "npc.json", b'{"n": 1}')
            try:
                first = await asyncio.wait_for(queue.get(), timeout=10)
                await asyncio.sleep(0.6)  # anything else from the same save
                events = [first]
                while not queue.empty():
                    events.append(queue.get_nowait())
                return events
            finally:
                stop.set()
                await task

    events = [e for e in asyncio.run(scenario()) if e["path"] == "npc.json"]
    assert events and all(e["type"] != "deleted" for e in events)


def test_watcher_reports_external_changes(tmp_path: Path) -> None:
    async def scenario() -> dict:
        hub, stop = ChangeHub(), asyncio.Event()
        async with hub.subscribe() as queue:
            task = asyncio.create_task(watch_library(tmp_path, hub, stop))
            await asyncio.sleep(0.5)  # let the OS watcher start
            (tmp_path / "npc.json").write_text("{}", encoding="utf-8")
            try:
                return await asyncio.wait_for(queue.get(), timeout=10)
            finally:
                stop.set()
                await task

    event = asyncio.run(scenario())
    assert event["path"] == "npc.json" and event["type"] in ("added", "modified")


def test_reopens_the_last_library_on_start(tmp_path: Path) -> None:
    settings = Settings(tmp_path / "config")
    with TestClient(base_url="http://127.0.0.1", app=create_app(settings=settings)) as c:
        res = c.post("/api/library/create", json={"path": str(tmp_path / "lib"), "name": "Last"})
        assert res.status_code == 200
    with TestClient(base_url="http://127.0.0.1", app=create_app(settings=settings)) as c:
        assert c.get("/api/library").json()["library"]["name"] == "Last"
    with TestClient(
        base_url="http://127.0.0.1", app=create_app(settings=settings, reopen_last=False)
    ) as c:
        assert c.get("/api/library").json()["open"] is False


def test_starts_without_a_library_when_the_last_one_is_gone(tmp_path: Path) -> None:
    settings = Settings(tmp_path / "config")
    settings.remember_library(tmp_path / "moved-away", "Gone")
    with TestClient(base_url="http://127.0.0.1", app=create_app(settings=settings)) as c:
        assert c.get("/api/library").json() == {"open": False, "library": None}
        assert c.get("/api/health").status_code == 200

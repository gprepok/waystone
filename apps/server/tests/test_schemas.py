import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator
from referencing import Registry, Resource

from waystone_server.app import create_app
from waystone_server.resources import schema_dir
from waystone_server.settings import Settings
from waystone_server.storage import create_library
from waystone_server.storage.events import EventLog
from waystone_server.storage.schemas import core_migrations, core_schemas

NOW = "2026-12-26T21:00:00Z"
WORLD = {
    "kind": "world",
    "schemaVersion": 1,
    "id": "01MAT744PTQMYV53X5KB9X7ASN",
    "name": "Forgotten Shores",
    "visibility": "players",
    "createdAt": NOW,
    "updatedAt": NOW,
}


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    with TestClient(
        base_url="http://127.0.0.1", app=create_app(settings=Settings(tmp_path / "config"))
    ) as c:
        c.post("/api/library/create", json={"path": str(tmp_path / "lib"), "name": "Test"})
        yield c


def test_core_kinds_and_versions_come_from_the_schemas() -> None:
    assert core_schemas().versions == {
        "library": 1,
        "world": 1,
        "campaign": 1,
        "character": 1,
        "npc": 1,
        "location": 1,
        "quest": 1,
        "faction": 1,
        "lore": 1,
        "session": 1,
        "encounter": 1,
        "map": 1,
        "player": 1,
        "dnd5e.spell": 1,
        "dnd5e.class": 1,
        "dnd5e.subclass": 1,
        "dnd5e.species": 1,
        "dnd5e.background": 1,
        "dnd5e.feat": 1,
        "dnd5e.item": 1,
        "dnd5e.weapon-property": 1,
        "dnd5e.monster": 1,
        "dnd5e.magic-item": 1,
        "dnd5e.rule": 1,
        "dnd5e.trap": 1,
        "dnd5e.table": 1,
        "dnd5e.reference": 1,
    }
    assert core_migrations().current_version("world") == 1


def test_valid_core_document_is_accepted(client: TestClient) -> None:
    res = client.put("/api/docs/worlds/w/world.json", json={"data": WORLD, "expectedRev": None})
    assert res.status_code == 200, res.text


def test_invalid_core_document_reports_issues(client: TestClient) -> None:
    bad = {**WORLD, "id": "nope", "visibility": "everyone", "typo": 1}
    res = client.put("/api/docs/worlds/w/world.json", json={"data": bad, "expectedRev": None})
    assert res.status_code == 422
    body = res.json()
    assert body["error"] == "invalid_document"
    assert {i["path"] for i in body["issues"]} == {"", "/id", "/visibility"}


def test_wrong_version_of_core_kind_is_rejected(client: TestClient) -> None:
    res = client.put(
        "/api/docs/w.json", json={"data": {**WORLD, "schemaVersion": 2}, "expectedRev": None}
    )
    assert res.status_code == 422


def test_unknown_kinds_are_not_schema_checked(client: TestClient) -> None:
    doc = {"kind": "dnd5e.character", "schemaVersion": 1, "anything": True}
    res = client.put("/api/docs/c.json", json={"data": doc, "expectedRev": None})
    assert res.status_code == 200


# --- what the server writes itself must match the shared schemas -------------------------------


def _validator(name: str) -> Draft202012Validator:
    schemas = [json.loads(f.read_text("utf-8")) for f in schema_dir().glob("*.schema.json")]
    registry = Registry().with_resources((s["$id"], Resource.from_contents(s)) for s in schemas)
    schema = next(s for s in schemas if s["$id"].endswith(f"/{name}.schema.json"))
    return Draft202012Validator(schema, registry=registry)


def test_created_library_file_matches_schema(tmp_path: Path) -> None:
    create_library(tmp_path / "lib", "My Library")
    data = json.loads((tmp_path / "lib" / "library.json").read_text("utf-8"))
    assert list(_validator("library").iter_errors(data)) == []


def test_logged_events_match_schema(tmp_path: Path) -> None:
    event = EventLog(tmp_path).append("c", "dice.roll", {"formula": "1d20", "result": 12})
    assert list(_validator("event").iter_errors(event)) == []

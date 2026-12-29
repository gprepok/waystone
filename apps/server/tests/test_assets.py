"""Pictures in the library (PLANNING.md Phase 3b, M1)."""

import io
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from waystone_server.app import create_app
from waystone_server.settings import Settings
from waystone_server.storage import Library, create_library
from waystone_server.storage.assets import inspect_picture
from waystone_server.storage.errors import InvalidDocument, NotFound
from waystone_server.storage.ids import new_ulid
from waystone_server.storage.publish import publish_player_view

TS = "2026-12-28T12:00:00.000Z"
W = new_ulid()
WORLD = f"worlds/coast-{W}"


def picture(width: int = 600, height: int = 400, fmt: str = "PNG") -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (width, height), (120, 160, 190)).save(out, fmt)
    return out.getvalue()


def npc(name: str, visibility: str, pic: dict[str, object] | None = None) -> dict[str, object]:
    return {
        "kind": "npc",
        "schemaVersion": 1,
        "id": new_ulid(),
        "worldId": W,
        "name": name,
        "category": "npc",
        "visibility": visibility,
        **({"picture": pic} if pic else {}),
        "createdAt": TS,
        "updatedAt": TS,
    }


@pytest.fixture
def lib(tmp_path: Path) -> Library:
    library = create_library(tmp_path / "dm", "Coast")
    library.documents.write(
        f"{WORLD}/world.json",
        {
            "kind": "world",
            "schemaVersion": 1,
            "id": W,
            "name": "The Coast",
            "visibility": "players",
            "createdAt": TS,
            "updatedAt": TS,
        },
        None,
    )
    return library


def test_stores_a_picture_beside_the_world(lib: Library) -> None:
    info = lib.assets.put(WORLD, picture(600, 400))
    assert info.path.startswith(f"{WORLD}/assets/") and info.path.endswith(".png")
    assert (info.width, info.height, info.content_type) == (600, 400, "image/png")
    assert (lib.root / info.path).read_bytes() == picture(600, 400)
    # Pictures aren't documents: they never show in document listings.
    assert all("/assets/" not in d.path for d in lib.documents.list())
    jpeg = lib.assets.put(WORLD, picture(fmt="JPEG"))
    assert jpeg.path.endswith(".jpg") and jpeg.content_type == "image/jpeg"


@pytest.mark.parametrize(
    "data",
    [b"not a picture", b"GIF89a" + b"\0" * 32, picture()[:100]],
    ids=["text", "gif", "truncated"],
)
def test_refuses_what_isnt_a_supported_picture(lib: Library, data: bytes) -> None:
    with pytest.raises(InvalidDocument):
        lib.assets.put(WORLD, data)


def test_refuses_a_gif_and_an_unknown_world(lib: Library) -> None:
    out = io.BytesIO()
    Image.new("RGB", (10, 10)).save(out, "GIF")
    with pytest.raises(InvalidDocument, match="PNG, JPEG or WebP"):
        inspect_picture(out.getvalue())
    with pytest.raises(NotFound):
        lib.assets.put(f"worlds/nowhere-{new_ulid()}", picture())
    with pytest.raises(InvalidDocument):
        lib.assets.put("packs/homebrew", picture())


def test_makes_smaller_copies_when_asked(lib: Library) -> None:
    info = lib.assets.put(WORLD, picture(3000, 2000))
    original, ctype = lib.assets.variant(info.path)
    assert ctype == "image/png" and original == lib.assets.file(info.path)
    small, ctype = lib.assets.variant(info.path, 300)  # the 1024 px copy (256 is too small)
    assert ctype == "image/webp" and ".waystone" in str(small)
    with Image.open(small) as img:
        assert img.size == (1024, 683)
    again, _ = lib.assets.variant(info.path, 1000)
    assert again == small  # cached
    # Wider than any copy, or a picture smaller than the copy: the original.
    assert lib.assets.variant(info.path, 4000)[0] == original
    tiny = lib.assets.put(WORLD, picture(200, 100))
    assert lib.assets.variant(tiny.path, 200)[0] == lib.assets.file(tiny.path)


def test_deleted_pictures_go_to_the_trash(lib: Library) -> None:
    info = lib.assets.put(WORLD, picture())
    result = lib.trash.put(info.path)
    assert result.item["documentKind"] == "asset" and result.documents == []
    assert not (lib.root / info.path).exists()
    lib.trash.restore(str(result.item["id"]))
    assert (lib.root / info.path).read_bytes() == picture()


def test_player_view_copies_only_the_pictures_shared_documents_use(
    lib: Library, tmp_path: Path
) -> None:
    shown = lib.assets.put(WORLD, picture(600, 400))
    secret = lib.assets.put(WORLD, picture(300, 300))
    unused = lib.assets.put(WORLD, picture(100, 100))
    pic = {"asset": shown.path, "width": 600, "height": 400}
    lib.documents.write(f"{WORLD}/entities/npcs/vex.json", npc("Vex", "players", pic), None)
    hidden = {"asset": secret.path, "width": 300, "height": 300}
    lib.documents.write(f"{WORLD}/entities/npcs/spy.json", npc("Spy", "dm", hidden), None)

    target = tmp_path / "players"
    publish_player_view(lib, target)
    assert (target / shown.path).read_bytes() == (lib.root / shown.path).read_bytes()
    assert not (target / secret.path).exists() and not (target / unused.path).exists()

    # Vex's picture is taken off: it leaves the player view too.
    stored = lib.documents.read(f"{WORLD}/entities/npcs/vex.json")
    data = {k: v for k, v in stored.data.items() if k != "picture"}
    lib.documents.write(f"{WORLD}/entities/npcs/vex.json", data, stored.rev)
    publish_player_view(lib, target)
    assert not (target / shown.path).exists()


def test_api_uploads_serves_and_deletes_pictures(lib: Library, tmp_path: Path) -> None:
    with TestClient(
        base_url="http://127.0.0.1", app=create_app(settings=Settings(tmp_path / "config"))
    ) as client:
        assert client.post("/api/library/open", json={"path": str(lib.root)}).status_code == 200
        res = client.post(f"/api/assets?world={WORLD}", content=picture(2600, 1300))
        assert res.status_code == 201, res.text
        info = res.json()
        assert (info["width"], info["height"], info["contentType"]) == (2600, 1300, "image/png")

        full = client.get(f"/api/assets/{info['path']}")
        assert full.status_code == 200 and full.headers["content-type"] == "image/png"
        assert "immutable" in full.headers["cache-control"]
        small = client.get(f"/api/assets/{info['path']}?w=256")
        assert small.headers["content-type"] == "image/webp"
        with Image.open(io.BytesIO(small.content)) as img:
            assert img.width == 256

        bad = client.post(f"/api/assets?world={WORLD}", content=b"hello")
        assert bad.status_code == 422 and bad.json()["error"] == "invalid_document"
        assert client.get(f"/api/assets/{WORLD}/assets/nothing.png").status_code == 404
        assert client.get("/api/assets/library.json").status_code == 404

        assert client.delete(f"/api/assets/{info['path']}").status_code == 204
        assert client.get(f"/api/assets/{info['path']}").status_code == 404
        assert client.get("/api/trash").json()[0]["documentKind"] == "asset"


def test_shared_maps_reach_the_player_view_with_their_pictures(
    lib: Library, tmp_path: Path
) -> None:
    def a_map(name: str, visibility: str, asset: str) -> dict[str, object]:
        return {
            "kind": "map",
            "schemaVersion": 1,
            "id": new_ulid(),
            "worldId": W,
            "name": name,
            "picture": {"asset": asset, "width": 600, "height": 400},
            "order": 0,
            "visibility": visibility,
            "dmNotes": "the cellar hides a tunnel",
            "createdAt": TS,
            "updatedAt": TS,
        }

    coast = lib.assets.put(WORLD, picture())
    lair = lib.assets.put(WORLD, picture(300, 200))
    lib.documents.write(f"{WORLD}/maps/coast.json", a_map("Coast", "players", coast.path), None)
    lib.documents.write(f"{WORLD}/maps/lair.json", a_map("Lair", "dm", lair.path), None)

    target = tmp_path / "players"
    publish_player_view(lib, target)
    shared = (target / f"{WORLD}/maps/coast.json").read_text("utf-8")
    assert "tunnel" not in shared
    assert (target / coast.path).is_file()
    assert not (target / f"{WORLD}/maps/lair.json").exists()
    assert not (target / lair.path).exists()


def test_player_view_keeps_only_shared_pins_and_hides_links_to_secrets(
    lib: Library, tmp_path: Path
) -> None:
    shown_npc, hidden_npc = npc("Vex", "players"), npc("Spy", "dm")
    lib.documents.write(f"{WORLD}/entities/npcs/vex.json", shown_npc, None)
    lib.documents.write(f"{WORLD}/entities/npcs/spy.json", hidden_npc, None)
    pin = {"x": 0.5, "y": 0.5, "visibility": "players"}
    area = {"points": [0.1, 0.1, 0.3, 0.1, 0.2, 0.3], "visibility": "players"}
    lib.documents.write(
        f"{WORLD}/maps/coast.json",
        {
            "kind": "map",
            "schemaVersion": 1,
            "id": new_ulid(),
            "worldId": W,
            "name": "Coast",
            "pins": [
                {**pin, "id": "vex", "link": {"kind": "npc", "id": shown_npc["id"]}},
                {**pin, "id": "spy", "link": {"kind": "npc", "id": hidden_npc["id"]}},
                {**pin, "id": "lair", "visibility": "dm", "label": "The lair"},
            ],
            "labels": [
                {"id": "a", "x": 0.2, "y": 0.2, "text": "THE COAST", "visibility": "players"},
                {"id": "b", "x": 0.4, "y": 0.4, "text": "Smugglers' cove", "visibility": "dm"},
            ],
            "areas": [
                {
                    **area,
                    "id": "vexs",
                    "name": "Vex's waters",
                    "link": {"kind": "npc", "id": shown_npc["id"]},
                },
                {
                    **area,
                    "id": "spys",
                    "name": "Quiet streets",
                    "note": "Watched.",
                    "link": {"kind": "npc", "id": hidden_npc["id"]},
                },
                {**area, "id": "den", "name": "The den", "visibility": "dm"},
            ],
            "visibility": "players",
            "createdAt": TS,
            "updatedAt": TS,
        },
        None,
    )
    target = tmp_path / "players"
    publish_player_view(lib, target)
    shared = json.loads((target / f"{WORLD}/maps/coast.json").read_text("utf-8"))
    assert [p["id"] for p in shared["pins"]] == ["vex", "spy"]
    assert shared["pins"][0]["link"]["id"] == shown_npc["id"]
    assert "link" not in shared["pins"][1]  # it stays a pin, without saying who it is
    assert [label["text"] for label in shared["labels"]] == ["THE COAST"]
    # Areas the same way: a link to something hidden goes, the area and its note stay.
    assert [a["id"] for a in shared["areas"]] == ["vexs", "spys"]
    assert shared["areas"][0]["link"]["id"] == shown_npc["id"]
    assert "link" not in shared["areas"][1] and shared["areas"][1]["note"] == "Watched."


def test_a_map_placed_on_a_hidden_map_stands_alone_in_the_player_view(
    lib: Library, tmp_path: Path
) -> None:
    def a_map(id_: str, visibility: str, placed_on: str | None) -> dict[str, object]:
        return {
            "kind": "map",
            "schemaVersion": 1,
            "id": id_,
            "worldId": W,
            "name": id_,
            "visibility": visibility,
            **(
                {"placement": {"mapId": placed_on, "x": 0.5, "y": 0.5, "width": 0.1}}
                if placed_on
                else {}
            ),
            "createdAt": TS,
            "updatedAt": TS,
        }

    region, secret, town, cove = new_ulid(), new_ulid(), new_ulid(), new_ulid()
    lib.documents.write(f"{WORLD}/maps/region.json", a_map(region, "players", None), None)
    lib.documents.write(f"{WORLD}/maps/secret.json", a_map(secret, "dm", None), None)
    lib.documents.write(f"{WORLD}/maps/town.json", a_map(town, "players", region), None)
    lib.documents.write(f"{WORLD}/maps/cove.json", a_map(cove, "players", secret), None)
    target = tmp_path / "players"
    publish_player_view(lib, target)
    read = lambda name: json.loads((target / f"{WORLD}/maps/{name}.json").read_text("utf-8"))  # noqa: E731
    assert read("town")["placement"]["mapId"] == region
    assert "placement" not in read("cove")


def test_a_drawn_map_is_stored_as_shapes(lib: Library) -> None:
    drawn = {
        "kind": "map",
        "schemaVersion": 1,
        "id": new_ulid(),
        "worldId": W,
        "name": "The lighthouse grounds",
        "drawing": {
            "width": 2000,
            "height": 1250,
            "background": "grid-paper",
            "grid": {"kind": "hexes", "size": 50, "label": "5 ft"},
            "shapes": [
                {
                    "id": "a",
                    "type": "stroke",
                    "style": "land",
                    "width": 90,
                    "points": [10, 10, 50, 60],
                },
                {"id": "b", "type": "area", "points": [0, 0, 10, 0, 10, 10]},
                {"id": "c", "type": "building", "x": 100, "y": 100, "w": 40, "h": 30},
                {"id": "d", "type": "stamp", "stamp": "tower", "x": 500, "y": 300, "size": 60},
            ],
        },
        "visibility": "dm",
        "createdAt": TS,
        "updatedAt": TS,
    }
    lib.documents.write(f"{WORLD}/maps/drawn.json", drawn, None)
    bad = {
        **drawn,
        "id": new_ulid(),
        "drawing": {
            **drawn["drawing"],
            "shapes": [{"id": "x", "type": "stamp", "stamp": "dragon", "x": 0, "y": 0, "size": 10}],
        },
    }  # type: ignore[dict-item]
    with pytest.raises(InvalidDocument):
        lib.documents.write(f"{WORLD}/maps/bad.json", bad, None)


def test_player_view_keeps_only_shared_areas_and_the_scale(lib: Library, tmp_path: Path) -> None:
    lib.documents.write(
        f"{WORLD}/maps/kingdoms.json",
        {
            "kind": "map",
            "schemaVersion": 1,
            "id": new_ulid(),
            "worldId": W,
            "name": "Kingdoms",
            "scale": {"unit": "mi", "width": 400},
            "areas": [
                {
                    "id": "a",
                    "name": "The Free Coast",
                    "points": [0, 0, 0.5, 0, 0.5, 0.5],
                    "visibility": "players",
                },
                {
                    "id": "b",
                    "name": "Cult lands",
                    "points": [0.5, 0.5, 1, 0.5, 1, 1],
                    "visibility": "dm",
                },
            ],
            "visibility": "players",
            "createdAt": TS,
            "updatedAt": TS,
        },
        None,
    )
    target = tmp_path / "players"
    publish_player_view(lib, target)
    shared = json.loads((target / f"{WORLD}/maps/kingdoms.json").read_text("utf-8"))
    assert [a["name"] for a in shared["areas"]] == ["The Free Coast"]
    assert shared["scale"] == {"unit": "mi", "width": 400}

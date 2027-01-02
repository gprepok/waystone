import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from waystone_server.app import create_app
from waystone_server.resources import schema_dir
from waystone_server.settings import Settings
from waystone_server.storage import ANY_REV, Library, create_library, open_library
from waystone_server.storage.errors import LibraryReadOnly
from waystone_server.storage.ids import new_ulid
from waystone_server.storage.publish import (
    _FIELDS,
    PublishRefused,
    player_copy,
    publish_player_view,
)

TS = "2026-12-27T12:00:00.000Z"
W_SHOWN, W_HIDDEN, C_SHOWN, C_HIDDEN = new_ulid(), new_ulid(), new_ulid(), new_ulid()
SHOWN = f"worlds/shown-{W_SHOWN}"
HIDDEN = f"worlds/hidden-{W_HIDDEN}"
CAMPAIGN = f"{SHOWN}/campaigns/open-{C_SHOWN}"
SECRET_CAMPAIGN = f"{SHOWN}/campaigns/secret-{C_HIDDEN}"


def world(id_: str, visibility: str) -> dict[str, object]:
    return {
        "kind": "world",
        "schemaVersion": 1,
        "id": id_,
        "name": f"World {visibility}",
        "visibility": visibility,
        "dmNotes": "the villain is the mayor",
        "createdAt": TS,
        "updatedAt": TS,
    }


def campaign(id_: str, visibility: str) -> dict[str, object]:
    return {
        "kind": "campaign",
        "schemaVersion": 1,
        "id": id_,
        "worldId": W_SHOWN,
        "name": f"Campaign {visibility}",
        "system": {"id": "dnd5e", "ruleset": "2024"},
        "status": "active",
        "visibility": visibility,
        "createdAt": TS,
        "updatedAt": TS,
    }


def npc(world_id: str, name: str, visibility: str) -> dict[str, object]:
    return {
        "kind": "npc",
        "schemaVersion": 1,
        "id": new_ulid(),
        "worldId": world_id,
        "name": name,
        "category": "npc",
        "visibility": visibility,
        "dmNotes": "secretly a vampire",
        "source": "srd-5.2:monster:bandit-captain",
        "stats": {
            "armorClass": "15",
            "abilities": dict.fromkeys(["str", "dex", "con", "int", "wis", "cha"], 10),
        },
        "links": [
            {"type": "rival", "target": new_ulid(), "visibility": "dm"},
            {"type": "ally", "target": new_ulid()},
        ],
        "createdAt": TS,
        "updatedAt": TS,
    }


def character(visibility: str) -> dict[str, object]:
    return {
        "kind": "character",
        "schemaVersion": 1,
        "id": new_ulid(),
        "campaignId": C_SHOWN,
        "name": f"PC {visibility}",
        "system": {"id": "dnd5e", "ruleset": "2024"},
        "visibility": visibility,
        "dmNotes": "cursed",
        "build": {
            "abilityScores": {
                "method": "manual",
                "base": dict.fromkeys(["str", "dex", "con", "int", "wis", "cha"], 10),
            },
            "classes": [{"key": "srd-5.2:class:fighter", "level": 1}],
        },
        "createdAt": TS,
        "updatedAt": TS,
    }


def player(name: str) -> dict[str, object]:
    return {
        "kind": "player",
        "schemaVersion": 1,
        "id": new_ulid(),
        "name": name,
        "active": True,
        "dmNotes": "phone: 555-0100",
        "createdAt": TS,
        "updatedAt": TS,
    }


@pytest.fixture
def dm(tmp_path: Path) -> Library:
    lib = create_library(tmp_path / "dm", "Forgotten Shores")
    d = lib.documents
    d.write(f"{SHOWN}/world.json", world(W_SHOWN, "players"), None)
    d.write(f"{HIDDEN}/world.json", world(W_HIDDEN, "dm"), None)
    d.write(f"{CAMPAIGN}/campaign.json", campaign(C_SHOWN, "players"), None)
    d.write(f"{SECRET_CAMPAIGN}/campaign.json", campaign(C_HIDDEN, "dm"), None)
    d.write(f"{CAMPAIGN}/players/alex.json", player("Alex"), None)
    d.write(f"{SECRET_CAMPAIGN}/players/bea.json", player("Bea"), None)
    d.write(f"{CAMPAIGN}/characters/pc-shown.json", character("players"), None)
    d.write(f"{CAMPAIGN}/characters/pc-hidden.json", character("dm"), None)
    d.write(f"{SHOWN}/entities/npcs/vex.json", npc(W_SHOWN, "Captain Vex", "players"), None)
    d.write(f"{SHOWN}/entities/npcs/spy.json", npc(W_SHOWN, "The Spy", "dm"), None)
    d.write(f"{HIDDEN}/entities/npcs/far.json", npc(W_HIDDEN, "Far Away", "players"), None)
    lib.events.append(CAMPAIGN, "roll", {"total": 20})
    return lib


def files(root: Path) -> list[str]:
    return sorted(p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file())


def test_publishes_only_what_players_may_see(dm: Library, tmp_path: Path) -> None:
    target = tmp_path / "share" / "players"
    result = publish_player_view(dm, target)
    assert files(target) == sorted(
        [
            "library.json",
            f"{SHOWN}/world.json",
            f"{CAMPAIGN}/campaign.json",
            f"{CAMPAIGN}/players/alex.json",
            f"{CAMPAIGN}/characters/pc-shown.json",
            f"{SHOWN}/entities/npcs/vex.json",
        ]
    )
    assert (result.published, result.removed, result.hidden) == (5, 0, 6)

    read = lambda p: json.loads((target / p).read_text("utf-8"))  # noqa: E731
    for path in files(target):
        assert "dmNotes" not in read(path), path
    vex = read(f"{SHOWN}/entities/npcs/vex.json")
    assert "stats" not in vex and "source" not in vex  # stat blocks stay with the DM
    assert [link["type"] for link in vex["links"]] == ["ally"]  # DM-only links are dropped
    assert read("library.json")["playerView"]["sourceId"] == dm.id
    # The DM library is untouched.
    assert "dmNotes" in json.loads((dm.root / f"{SHOWN}/world.json").read_text("utf-8"))


def test_player_view_opens_read_only(dm: Library, tmp_path: Path) -> None:
    publish_player_view(dm, tmp_path / "players")
    view = open_library(tmp_path / "players")
    assert view.read_only == "player_view"
    assert view.player_view is not None and view.player_view["sourceId"] == dm.id
    with pytest.raises(LibraryReadOnly):
        view.documents.write(f"{SHOWN}/world.json", world(W_SHOWN, "players"), ANY_REV)
    with pytest.raises(PublishRefused):
        publish_player_view(view, tmp_path / "elsewhere")  # a player view can't publish


def test_republishing_updates_and_takes_out_what_is_no_longer_shared(
    dm: Library, tmp_path: Path
) -> None:
    target = tmp_path / "players"
    publish_player_view(dm, target)
    before = (target / f"{CAMPAIGN}/campaign.json").stat().st_mtime_ns

    doc = dm.documents.read(f"{SHOWN}/entities/npcs/vex.json")
    dm.documents.write(doc.path, {**doc.data, "visibility": "dm"}, doc.rev)
    result = publish_player_view(dm, target)

    assert not (target / f"{SHOWN}/entities/npcs").exists()  # emptied folders go too
    assert result.removed == 1
    # Unchanged documents aren't rewritten, so sync tools don't re-upload them.
    assert (target / f"{CAMPAIGN}/campaign.json").stat().st_mtime_ns == before


def test_hiding_a_world_hides_everything_in_it(dm: Library, tmp_path: Path) -> None:
    doc = dm.documents.read(f"{SHOWN}/world.json")
    dm.documents.write(doc.path, {**doc.data, "visibility": "dm"}, doc.rev)
    publish_player_view(dm, tmp_path / "players")
    assert files(tmp_path / "players") == ["library.json"]


def test_never_writes_into_another_folder(dm: Library, tmp_path: Path) -> None:
    busy = tmp_path / "busy"
    busy.mkdir()
    (busy / "taxes.xlsx").write_text("important")
    other = create_library(tmp_path / "other", "Other")
    for target in (busy, other.root, dm.root, dm.root / "share", tmp_path):
        with pytest.raises(PublishRefused):
            publish_player_view(dm, target)
    assert (busy / "taxes.xlsx").read_text() == "important"
    assert files(other.root) == ["library.json"]


def test_api_publish_remembers_the_folder(tmp_path: Path, dm: Library) -> None:
    with TestClient(
        base_url="http://127.0.0.1", app=create_app(settings=Settings(tmp_path / "config"))
    ) as client:
        assert client.post("/api/library/open", json={"path": str(dm.root)}).status_code == 200
        assert client.get("/api/publish").json() == {"target": None}
        res = client.post("/api/publish", json={"folder": str(tmp_path / "players")})
        assert res.status_code == 200, res.text
        assert res.json()["published"] == 5
        target = client.get("/api/publish").json()["target"]
        assert target["folder"] == str((tmp_path / "players").resolve())
        refused = client.post("/api/publish", json={"folder": str(dm.root)})
        assert refused.status_code == 409 and refused.json()["error"] == "publish_refused"

        # Players open it: read-only, marked as a player view.
        info = client.post("/api/library/open", json={"path": str(tmp_path / "players")}).json()
        assert info["readOnly"] == "player_view" and info["playerView"]["sourceId"] == dm.id


def location(id_: str, name: str, visibility: str, parent: str | None = None) -> dict[str, object]:
    return {
        "kind": "location",
        "schemaVersion": 1,
        "id": id_,
        "worldId": W_SHOWN,
        "name": name,
        "type": "city",
        **({"parentId": parent} if parent else {}),
        "visibility": visibility,
        "createdAt": TS,
        "updatedAt": TS,
    }


def test_references_to_hidden_things_are_left_out(dm: Library, tmp_path: Path) -> None:
    secret_region, port, hideout = new_ulid(), new_ulid(), new_ulid()
    d = dm.documents
    d.write(
        f"{SHOWN}/entities/locations/region.json",
        location(secret_region, "Secret Region", "dm"),
        None,
    )
    d.write(
        f"{SHOWN}/entities/locations/port.json",
        location(port, "Port", "players", secret_region),
        None,
    )
    d.write(
        f"{SHOWN}/entities/locations/hideout.json", location(hideout, "Hideout", "dm", port), None
    )
    vex = d.read(f"{SHOWN}/entities/npcs/vex.json")
    d.write(vex.path, {**vex.data, "locationId": hideout}, vex.rev)
    camp = d.read(f"{CAMPAIGN}/campaign.json")
    involves = {"locations": [port, hideout], "npcs": [vex.data["id"]]}
    d.write(camp.path, {**camp.data, "involves": involves}, camp.rev)

    target = tmp_path / "players"
    publish_player_view(dm, target)
    read = lambda p: json.loads((target / p).read_text("utf-8"))  # noqa: E731
    assert not (target / f"{SHOWN}/entities/locations/region.json").exists()
    assert "parentId" not in read(f"{SHOWN}/entities/locations/port.json")  # parent is hidden
    assert "locationId" not in read(f"{SHOWN}/entities/npcs/vex.json")  # hideout is hidden
    assert read(f"{CAMPAIGN}/campaign.json")["involves"] == {
        "locations": [port],
        "npcs": [vex.data["id"]],
    }


def test_quests_keep_their_secrets(dm: Library, tmp_path: Path) -> None:
    port, hideout = new_ulid(), new_ulid()
    d = dm.documents
    d.write(f"{SHOWN}/entities/locations/port.json", location(port, "Port", "players"), None)
    d.write(f"{SHOWN}/entities/locations/hideout.json", location(hideout, "Hideout", "dm"), None)
    spy = d.read(f"{SHOWN}/entities/npcs/spy.json")  # a DM-only NPC
    quest = {
        "kind": "quest",
        "schemaVersion": 1,
        "id": new_ulid(),
        "campaignId": C_SHOWN,
        "name": "The Drowned Crown",
        "status": "active",
        "giverId": spy.data["id"],
        "locationIds": [port, hideout],
        "objectives": [
            {"id": "a", "text": "Find the crown", "done": False, "visibility": "players"},
            {"id": "b", "text": "Betray the guild", "done": False, "visibility": "dm"},
        ],
        "rewards": [
            {"id": "r1", "type": "coins", "amount": 500, "unit": "gp", "visibility": "players"},
            {
                "id": "r2",
                "type": "item",
                "item": "srd-5.2:magic-item:trident-of-fish-command",
                "quantity": 1,
                "visibility": "dm",
            },
        ],
        "visibility": "players",
        "dmNotes": "the crown is cursed",
        "createdAt": TS,
        "updatedAt": TS,
    }
    d.write(f"{CAMPAIGN}/quests/crown.json", quest, None)
    d.write(f"{SECRET_CAMPAIGN}/quests/other.json", {**quest, "id": new_ulid()}, None)

    target = tmp_path / "players"
    publish_player_view(dm, target)
    shared = json.loads((target / f"{CAMPAIGN}/quests/crown.json").read_text("utf-8"))
    assert [o["text"] for o in shared["objectives"]] == ["Find the crown"]
    assert [r["id"] for r in shared["rewards"]] == ["r1"]
    assert shared["locationIds"] == [port]
    assert "giverId" not in shared and "dmNotes" not in shared
    assert not (target / f"{SECRET_CAMPAIGN}/quests/other.json").exists()  # its campaign is hidden


def test_factions_and_lore_keep_hidden_links_out(dm: Library, tmp_path: Path) -> None:
    d = dm.documents
    guild, cult, history, secret_lore = new_ulid(), new_ulid(), new_ulid(), new_ulid()
    hideout = new_ulid()
    spy = d.read(f"{SHOWN}/entities/npcs/spy.json")  # DM-only
    vex = d.read(f"{SHOWN}/entities/npcs/vex.json")  # shared
    d.write(f"{SHOWN}/entities/locations/hideout.json", location(hideout, "Hideout", "dm"), None)
    common = {"schemaVersion": 1, "worldId": W_SHOWN, "createdAt": TS, "updatedAt": TS}
    d.write(
        f"{SHOWN}/entities/factions/guild.json",
        {**common, "kind": "faction", "id": guild, "name": "Guild", "visibility": "players",
         "leaderId": spy.data["id"], "headquartersId": hideout, "dmNotes": "they fund the cult"},
        None,
    )  # fmt: skip
    d.write(
        f"{SHOWN}/entities/factions/cult.json",
        {**common, "kind": "faction", "id": cult, "name": "Cult", "visibility": "dm"},
        None,
    )
    for id_, name, visibility in (
        (history, "The Flood", "players"),
        (secret_lore, "The Pact", "dm"),
    ):
        d.write(
            f"{SHOWN}/entities/lore/{name}.json",
            {
                **common,
                "kind": "lore",
                "id": id_,
                "name": name,
                "category": "history",
                "visibility": visibility,
            },
            None,
        )
    d.write(vex.path, {**vex.data, "factionId": cult}, vex.rev)
    camp = d.read(f"{CAMPAIGN}/campaign.json")
    involves = {"factions": [guild, cult], "lore": [history, secret_lore]}
    d.write(camp.path, {**camp.data, "involves": involves}, camp.rev)

    target = tmp_path / "players"
    publish_player_view(dm, target)
    read = lambda p: json.loads((target / p).read_text("utf-8"))  # noqa: E731
    shared = read(f"{SHOWN}/entities/factions/guild.json")
    assert "leaderId" not in shared and "headquartersId" not in shared and "dmNotes" not in shared
    assert not (target / f"{SHOWN}/entities/factions/cult.json").exists()
    assert not (target / f"{SHOWN}/entities/lore/The Pact.json").exists()
    assert "factionId" not in read(f"{SHOWN}/entities/npcs/vex.json")
    assert read(f"{CAMPAIGN}/campaign.json")["involves"] == {"factions": [guild], "lore": [history]}


def test_mentions_of_hidden_things_become_plain_text(dm: Library, tmp_path: Path) -> None:
    d = dm.documents
    vex = d.read(f"{SHOWN}/entities/npcs/vex.json")  # shared
    spy = d.read(f"{SHOWN}/entities/npcs/spy.json")  # DM-only
    world_doc = d.read(f"{SHOWN}/world.json")
    text = (
        f"Ask @[Captain Vex](npc:{vex.data['id']}) about "
        f"@[the stranger](npc:{spy.data['id']}) in the harbour."
    )
    d.write(world_doc.path, {**world_doc.data, "description": text}, world_doc.rev)

    target = tmp_path / "players"
    publish_player_view(dm, target)
    shared = json.loads((target / f"{SHOWN}/world.json").read_text("utf-8"))
    assert shared["description"] == (
        f"Ask @[Captain Vex](npc:{vex.data['id']}) about the stranger in the harbour."
    )


def species(slug: str, visibility: str) -> dict[str, object]:
    return {
        "kind": "dnd5e.species",
        "schemaVersion": 1,
        "key": f"homebrew:species:{slug}",
        "name": slug.title(),
        "creatureType": "Humanoid",
        "size": {"text": "Medium", "options": ["Medium"]},
        "speed": {"text": "30 feet", "feet": 30},
        "traits": [{"name": "Moonlit", "description": "You glow faintly."}],
        "rules": {"hitPointsPerLevel": 1},
        "source": {"pack": "homebrew"},
        "visibility": visibility,
        "createdAt": TS,
        "updatedAt": TS,
    }


def test_homebrew_is_shared_only_when_marked(dm: Library, tmp_path: Path) -> None:
    dm.documents.write("packs/homebrew/species/moonkin.json", species("moonkin", "players"), None)
    dm.documents.write("packs/homebrew/species/secretfolk.json", species("secretfolk", "dm"), None)
    target = tmp_path / "players"
    publish_player_view(dm, target)
    assert "packs/homebrew/species/moonkin.json" in files(target)
    assert "packs/homebrew/species/secretfolk.json" not in files(target)

    # Sharing it no more takes it out of the player view.
    stored = dm.documents.read("packs/homebrew/species/moonkin.json")
    dm.documents.write(
        "packs/homebrew/species/moonkin.json", {**stored.data, "visibility": "dm"}, stored.rev
    )
    publish_player_view(dm, target)
    assert not any(p.startswith("packs/") for p in files(target))


def test_homebrew_species_are_validated(dm: Library) -> None:
    from waystone_server.storage.errors import InvalidDocument

    bad = {**species("broken", "dm"), "size": {"text": "Huge", "options": ["Huge"]}}
    with pytest.raises(InvalidDocument):
        dm.documents.write("packs/homebrew/species/broken.json", bad, None)


def test_sessions_share_their_recap_but_not_the_dm_notes(dm: Library, tmp_path: Path) -> None:
    def session(number: int, visibility: str) -> dict[str, object]:
        return {
            "kind": "session",
            "schemaVersion": 1,
            "id": new_ulid(),
            "campaignId": C_SHOWN,
            "number": number,
            "name": f"Session {number}",
            "date": "2026-12-27",
            "recap": "The party met Captain Vex.",
            "dmNotes": "Vex is the spy.",
            "fight": {
                "name": "Ambush",
                "startedAt": TS,
                "round": 2,
                "combatants": [{"id": "a", "name": "Bandit", "hitPoints": 3}],
            },
            "scenes": [{"id": "s1", "title": "The ambush at the bridge"}],
            "threads": [{"id": "t1", "text": "Vex is the spy"}],
            "checklist": [{"id": "c1", "text": "Print the map"}],
            "awarded": [{"source": C_SHOWN, "reward": "gp", "left": True}],
            "xpAwarded": {"at": TS, "each": 800, "to": []},
            "visibility": visibility,
            "createdAt": TS,
            "updatedAt": TS,
        }

    dm.documents.write(f"{CAMPAIGN}/sessions/one.json", session(1, "players"), None)
    dm.documents.write(f"{CAMPAIGN}/sessions/two.json", session(2, "dm"), None)
    target = tmp_path / "players"
    publish_player_view(dm, target)
    assert f"{CAMPAIGN}/sessions/one.json" in files(target)
    assert f"{CAMPAIGN}/sessions/two.json" not in files(target)
    shared = json.loads((target / f"{CAMPAIGN}/sessions/one.json").read_text("utf-8"))
    assert shared["recap"] == "The party met Captain Vex." and "dmNotes" not in shared
    # Monsters' HP and the DM's plan stay with the DM.
    assert not {"fight", "scenes", "threads", "checklist", "awarded", "xpAwarded"} & shared.keys()
    # The event log (rolls) never goes to the player view.
    assert not any("/events/" in p for p in files(target))


def test_scene_secrets_and_read_aloud_stay_with_the_dm(dm: Library, tmp_path: Path) -> None:
    inn, cave = new_ulid(), new_ulid()
    shown = {**location(inn, "The Leaky Lantern", "players"), "readAloud": "Fog presses in."}
    dm.documents.write(f"{SHOWN}/entities/locations/inn.json", shown, None)
    dm.documents.write(f"{SHOWN}/entities/locations/cave.json", location(cave, "Cave", "dm"), None)
    stored = dm.documents.read(f"{CAMPAIGN}/campaign.json")
    secret = {"id": "s1", "text": "The mayor is the villain", "found": False}
    playing = {**stored.data, "partyLocationId": cave, "secrets": [secret]}
    dm.documents.write(f"{CAMPAIGN}/campaign.json", playing, stored.rev)

    target = tmp_path / "players"
    publish_player_view(dm, target)
    read = lambda p: json.loads((target / p).read_text("utf-8"))  # noqa: E731
    campaign_copy = read(f"{CAMPAIGN}/campaign.json")
    assert "secrets" not in campaign_copy
    assert "partyLocationId" not in campaign_copy  # the cave is hidden
    assert "readAloud" not in read(f"{SHOWN}/entities/locations/inn.json")

    # Where the party is, once it's a shared place, is shared.
    stored = dm.documents.read(f"{CAMPAIGN}/campaign.json")
    at_inn = {**stored.data, "partyLocationId": inn}
    dm.documents.write(f"{CAMPAIGN}/campaign.json", at_inn, stored.rev)
    publish_player_view(dm, target)
    assert read(f"{CAMPAIGN}/campaign.json")["partyLocationId"] == inn


def test_encounters_keep_their_secret_treasure(dm: Library, tmp_path: Path) -> None:
    encounter = {
        "kind": "encounter",
        "schemaVersion": 1,
        "id": new_ulid(),
        "campaignId": C_SHOWN,
        "name": "Bandits on the road",
        "status": "ready",
        "monsters": [{"id": "a", "monster": "srd-5.2:monster:bandit", "count": 4}],
        "treasure": [
            {"id": "t1", "type": "coins", "amount": 20, "unit": "gp", "visibility": "players"},
            {"id": "t2", "type": "other", "text": "A map to the hideout", "visibility": "dm"},
        ],
        "dmNotes": "They flee at half strength.",
        "visibility": "players",
        "createdAt": TS,
        "updatedAt": TS,
    }
    dm.documents.write(f"{CAMPAIGN}/encounters/road.json", encounter, None)
    target = tmp_path / "players"
    publish_player_view(dm, target)
    shared = json.loads((target / f"{CAMPAIGN}/encounters/road.json").read_text("utf-8"))
    assert [t["id"] for t in shared["treasure"]] == ["t1"]
    assert "dmNotes" not in shared


def _publishable_schemas() -> dict[str, set[str]]:
    """Each kind that can reach the player view, and its fields: kinds with a visibility of their
    own, and players (real people), who show with their campaign."""
    kinds: dict[str, set[str]] = {}
    for path in sorted(schema_dir().glob("*.schema.json")):
        schema = json.loads(path.read_text(encoding="utf-8"))
        props = schema.get("properties", {})
        kind = props.get("kind", {}).get("const")
        if kind and ("visibility" in props or kind == "player"):
            kinds[kind] = set(props)
    return kinds


def test_every_field_is_either_shared_or_dm_only() -> None:
    """A field added to a schema fails here until someone decides who sees it (issue #20)."""
    kinds = _publishable_schemas()
    assert "npc" in kinds and "dnd5e.spell" in kinds and "player" in kinds
    for kind, fields in kinds.items():
        assert kind in _FIELDS, f"{kind}: add it to _FIELDS in publish.py"
        shared, dm_only = (set(f) for f in _FIELDS[kind])
        assert not shared & dm_only, f"{kind}: both shared and DM only: {sorted(shared & dm_only)}"
        assert not fields - shared - dm_only, (
            f"{kind}: decide whether players see {sorted(fields - shared - dm_only)} (_FIELDS)"
        )
        assert not (shared | dm_only) - fields, (
            f"{kind}: not in the schema: {sorted((shared | dm_only) - fields)}"
        )
    assert not set(_FIELDS) - set(kinds), f"no such kinds: {sorted(set(_FIELDS) - set(kinds))}"


def test_dm_only_entries_are_dropped_at_any_depth() -> None:
    doc = {
        "kind": "lore",
        "id": "01ARYZ6S41041061050R3GG28A",
        "name": "The Drowned Crown",
        "visibility": "players",
        "links": [
            {
                "kind": "npc",
                "id": "a",
                "visibility": "players",
                "note": {"visibility": "dm", "x": 1},
            },
            {"kind": "npc", "id": "b", "visibility": "dm"},
            [{"deeper": [{"visibility": "dm"}, {"visibility": "players", "keep": True}]}],
        ],
        "dmNotes": "She's the heir.",
        "ext": {"plugin": {"secret": True}},
        "surprise": "a field no list names",
    }
    assert player_copy(doc) == {
        "kind": "lore",
        "id": "01ARYZ6S41041061050R3GG28A",
        "name": "The Drowned Crown",
        "visibility": "players",
        "links": [
            {"kind": "npc", "id": "a", "visibility": "players"},
            [{"deeper": [{"visibility": "players", "keep": True}]}],
        ],
    }


def test_a_drawings_dm_only_shapes_stay_with_the_dm() -> None:
    room = {"id": "r", "type": "room", "form": "rect", "x": 0, "y": 0, "w": 100, "h": 100}
    trap = {"id": "t", "type": "stamp", "stamp": "trap", "x": 50, "y": 50, "size": 50}
    door = {"id": "d", "type": "opening", "kind": "secret", "x": 50, "y": 0, "width": 50}
    doc = {
        "kind": "map",
        "id": "01ARYZ6S41041061050R3GG28A",
        "name": "The inn",
        "visibility": "players",
        "drawing": {
            "width": 2000,
            "height": 1250,
            "background": "grid-paper",
            "shapes": [room, {**trap, "visibility": "dm"}, {**door, "visibility": "dm"}],
        },
    }
    assert player_copy(doc)["drawing"]["shapes"] == [room]


def test_the_party_stash_keeps_its_secrets() -> None:
    wand = {"id": "w", "item": "srd-5.2:magic-item:wand-of-magic-missiles", "quantity": 1}
    doc = {
        "kind": "campaign",
        "id": "01ARYZ6S41041061050R3GG28A",
        "name": "The Drowned Crown",
        "visibility": "players",
        "stash": {
            "coins": {"gp": 312},
            "items": [
                {
                    "id": "p",
                    "item": "srd-5.2:item:potion-of-healing",
                    "quantity": 3,
                    "carrier": "the cart",
                },
                {
                    **wand,
                    "visibility": "dm",
                    "cover": "a carved wand",
                    "carriedBy": "01ARYZ6S41041061050R3GG28C",
                },
                {"id": "x", "name": "The real map", "quantity": 1, "visibility": "dm"},
            ],
            "history": [
                {"id": "h1", "at": "2027-01-02T10:00:00Z", "kind": "in", "what": "3 gp"},
                {
                    "id": "h2",
                    "at": "2027-01-02T10:00:00Z",
                    "kind": "in",
                    "what": "Wand",
                    "visibility": "dm",
                },
            ],
        },
    }
    stash = player_copy(doc)["stash"]
    assert stash["coins"] == {"gp": 312}
    assert stash["items"] == [
        {"id": "p", "item": "srd-5.2:item:potion-of-healing", "quantity": 3, "carrier": "the cart"},
        {
            "id": "w",
            "quantity": 1,
            "carriedBy": "01ARYZ6S41041061050R3GG28C",
            "name": "a carved wand",
        },
    ]
    assert [h["id"] for h in stash["history"]] == ["h1"]


def test_a_kind_nobody_classified_is_never_published() -> None:
    assert player_copy({"kind": "prophecy", "name": "The end", "visibility": "players"}) is None

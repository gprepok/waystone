import json
import os
from pathlib import Path

import pytest

from waystone_server.storage import ANY_REV, create_library, open_library
from waystone_server.storage.atomic import atomic_write_bytes, encode_json, revision
from waystone_server.storage.conflicts import find_conflict_copies
from waystone_server.storage.documents import DocumentStore
from waystone_server.storage.errors import (
    InvalidDocument,
    InvalidLibrary,
    InvalidPath,
    NewerSchema,
    NotFound,
    RevisionConflict,
)
from waystone_server.storage.events import EventLog
from waystone_server.storage.ids import MonotonicUlids, new_ulid
from waystone_server.storage.migrations import MigrationRegistry
from waystone_server.storage.paths import long_path, plain_path, validate_rel_path

NPC = {"kind": "npc", "schemaVersion": 1, "name": "Mira"}


@pytest.fixture
def store(tmp_path: Path) -> DocumentStore:
    return DocumentStore(tmp_path, MigrationRegistry())


# --- ids & paths -------------------------------------------------------------------------------


def test_monotonic_ulids_increase_within_a_millisecond_and_when_clock_steps_back() -> None:
    gen = MonotonicUlids()
    ids = [gen(5_000) for _ in range(1000)] + [gen(4_000), gen(5_001)]
    assert ids == sorted(ids) and len(set(ids)) == len(ids)


def test_events_logged_in_the_same_millisecond_keep_their_order(tmp_path: Path) -> None:
    log = EventLog(tmp_path)
    written = [log.append("c", "dice.roll", {"i": i})["id"] for i in range(200)]
    assert [e["id"] for e in log.read("c")] == written


def test_ulids_are_unique_sortable_and_filename_safe() -> None:
    a, b = new_ulid(1_000), new_ulid(2_000)
    assert len(a) == 26 and a < b
    assert len({new_ulid() for _ in range(1000)}) == 1000


@pytest.mark.parametrize(
    "rel",
    ["worlds/w1/world.json", "a.json", "x (John's conflicted copy).json", "foo-DESKTOP-1.json"],
)
def test_valid_paths(rel: str) -> None:
    assert validate_rel_path(rel).as_posix() == rel


@pytest.mark.parametrize(
    "rel",
    [
        "",
        "/abs.json",
        "../escape.json",
        "a/../../b.json",
        "a\\b.json",
        "C:/x.json",
        ".waystone/index.json",
        ".hidden.json",
        "con.json",
        "trailing./x.json",
        "a/b?.json",
    ],
)
def test_invalid_paths(rel: str) -> None:
    with pytest.raises(InvalidPath):
        validate_rel_path(rel)


# --- atomic writes -----------------------------------------------------------------------------


def test_atomic_write_leaves_no_temp_files(tmp_path: Path) -> None:
    target = tmp_path / "sub" / "doc.json"
    atomic_write_bytes(target, b"one")
    atomic_write_bytes(target, b"two")
    assert target.read_bytes() == b"two"
    assert [p.name for p in target.parent.iterdir()] == ["doc.json"]


def test_encoding_is_stable_and_readable() -> None:
    data = {"name": "Élodie", "n": 1}
    assert encode_json(data) == encode_json(data)
    assert "Élodie" in encode_json(data).decode("utf-8")
    assert encode_json(data).endswith(b"\n")


# --- documents ---------------------------------------------------------------------------------


def test_create_read_update_delete(store: DocumentStore) -> None:
    rev1 = store.write("npcs/a.json", NPC, expected_rev=None)
    doc = store.read("npcs/a.json")
    assert doc.data == NPC and doc.rev == rev1

    rev2 = store.write("npcs/a.json", {**NPC, "name": "Mira the Bold"}, expected_rev=rev1)
    assert rev2 != rev1
    assert store.read("npcs/a.json").data["name"] == "Mira the Bold"

    store.delete("npcs/a.json", expected_rev=rev2)
    with pytest.raises(NotFound):
        store.read("npcs/a.json")


def test_create_refuses_existing_file(store: DocumentStore) -> None:
    store.write("a.json", NPC, expected_rev=None)
    with pytest.raises(RevisionConflict):
        store.write("a.json", NPC, expected_rev=None)


def test_stale_revision_is_rejected_and_reports_current(store: DocumentStore) -> None:
    rev1 = store.write("a.json", NPC, expected_rev=None)
    # Someone else (another device via OneDrive) changes the file.
    (store.root / "a.json").write_text(json.dumps({**NPC, "name": "Other"}), encoding="utf-8")
    with pytest.raises(RevisionConflict) as exc:
        store.write("a.json", {**NPC, "name": "Mine"}, expected_rev=rev1)
    assert exc.value.current_rev == store.read("a.json").rev
    # "Last save wins" after the user confirms the warning.
    store.write("a.json", {**NPC, "name": "Mine"}, expected_rev=ANY_REV)
    assert store.read("a.json").data["name"] == "Mine"


def test_revision_ignores_mtime_only_changes(store: DocumentStore) -> None:
    rev = store.write("a.json", NPC, expected_rev=None)
    (store.root / "a.json").touch()
    assert store.read("a.json").rev == rev


@pytest.mark.parametrize(
    "data",
    [[], {"schemaVersion": 1}, {"kind": "npc"}, {"kind": "npc", "schemaVersion": "1"},
     {"kind": "npc", "schemaVersion": True}, {"kind": "", "schemaVersion": 1}],
)  # fmt: skip
def test_invalid_documents_are_rejected(store: DocumentStore, data: object) -> None:
    with pytest.raises(InvalidDocument):
        store.write("a.json", data, expected_rev=None)


def test_only_json_files_are_documents(store: DocumentStore) -> None:
    with pytest.raises(InvalidPath):
        store.write("a.txt", NPC, expected_rev=None)


def test_corrupt_file_is_reported(store: DocumentStore) -> None:
    (store.root / "a.json").write_text("{not json", encoding="utf-8")
    with pytest.raises(InvalidDocument):
        store.read("a.json")


def test_list_skips_cache_and_temp_files(store: DocumentStore) -> None:
    store.write("worlds/w/world.json", {"kind": "world", "schemaVersion": 1}, expected_rev=None)
    store.write("worlds/w/npcs/a.json", NPC, expected_rev=None)
    (store.root / ".waystone").mkdir()
    (store.root / ".waystone" / "index.json").write_text("{}", encoding="utf-8")
    (store.root / "worlds" / "w" / ".a.json.123.tmp").write_text("{}", encoding="utf-8")

    assert [d.path for d in store.list()] == ["worlds/w/npcs/a.json", "worlds/w/world.json"]
    assert [d.path for d in store.list("worlds/w/npcs")] == ["worlds/w/npcs/a.json"]
    assert store.list("missing") == []


# --- migrations --------------------------------------------------------------------------------


def make_registry() -> MigrationRegistry:
    reg = MigrationRegistry()
    reg.define("npc", 3)

    @reg.register("npc", 1)
    def split_name(doc: dict) -> dict:
        doc["displayName"] = doc.pop("name")
        return doc

    @reg.register("npc", 2)
    def add_tags(doc: dict) -> dict:
        doc.setdefault("tags", [])
        return doc

    return reg


def test_old_documents_are_migrated_on_read_and_saved_in_new_format(tmp_path: Path) -> None:
    store = DocumentStore(tmp_path, make_registry())
    (tmp_path / "a.json").write_bytes(encode_json(NPC))

    doc = store.read("a.json")
    assert doc.migrated
    assert doc.data == {"kind": "npc", "schemaVersion": 3, "displayName": "Mira", "tags": []}
    # The file isn't touched until the next save.
    assert json.loads((tmp_path / "a.json").read_bytes()) == NPC

    store.write("a.json", doc.data, expected_rev=doc.rev)
    assert not store.read("a.json").migrated


def test_documents_from_a_newer_app_are_read_only(tmp_path: Path) -> None:
    store = DocumentStore(tmp_path, make_registry())
    future = {"kind": "npc", "schemaVersion": 9, "displayName": "X", "newField": 1}
    (tmp_path / "a.json").write_bytes(encode_json(future))

    doc = store.read("a.json")
    assert doc.read_only and doc.data == future
    with pytest.raises(NewerSchema):
        store.write(
            "a.json", {"kind": "npc", "schemaVersion": 3, "displayName": "X"}, expected_rev=ANY_REV
        )


def test_known_kinds_must_be_written_at_current_version(tmp_path: Path) -> None:
    store = DocumentStore(tmp_path, make_registry())
    with pytest.raises(InvalidDocument):
        store.write("a.json", NPC, expected_rev=None)


def test_unknown_kinds_pass_through(store: DocumentStore) -> None:
    store.write("a.json", {"kind": "dnd5e.spell", "schemaVersion": 7}, expected_rev=None)
    assert not store.read("a.json").migrated


# --- conflict copies ---------------------------------------------------------------------------


def test_detects_sync_tool_conflict_copies(tmp_path: Path) -> None:
    ulid = new_ulid()
    files = [
        f"npcs/{ulid}.json",
        f"npcs/{ulid}-DESKTOP-AB12CD.json",  # OneDrive
        "notes/tavern.json",
        "notes/tavern (Gergo's conflicted copy 2026-12-26).json",  # Dropbox
        "notes/tavern.sync-conflict-20261226-101500-ABCDEFG.json",  # Syncthing
        "notes/tavern (1).json",  # Google Drive
        "notes/tavern-keeper.json",  # NOT a conflict: user-named file with a dash
        "library.json",
        "library-LAPTOP.json",  # OneDrive, fixed name
    ]
    for rel in files:
        (tmp_path / rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / rel).write_text("{}", encoding="utf-8")

    found = {(c.path, c.original) for c in find_conflict_copies(tmp_path)}
    assert found == {
        (f"npcs/{ulid}-DESKTOP-AB12CD.json", f"npcs/{ulid}.json"),
        ("notes/tavern (Gergo's conflicted copy 2026-12-26).json", "notes/tavern.json"),
        ("notes/tavern.sync-conflict-20261226-101500-ABCDEFG.json", "notes/tavern.json"),
        ("notes/tavern (1).json", "notes/tavern.json"),
        ("library-LAPTOP.json", "library.json"),
    }


# --- event log ---------------------------------------------------------------------------------


def test_events_append_and_read(tmp_path: Path) -> None:
    log = EventLog(tmp_path)
    stream = "worlds/w/campaigns/c"
    e1 = log.append(stream, "dice.roll", {"formula": "1d20+5", "result": 17})
    e2 = log.append(stream, "combat.defeated", {"monster": "goblin"})
    e3 = log.append(stream, "dice.roll", {"formula": "2d6", "result": 4})

    assert [e["id"] for e in log.read(stream)] == [e1["id"], e2["id"], e3["id"]]
    assert [e["id"] for e in log.read(stream, after=e1["id"])] == [e2["id"], e3["id"]]
    assert [e["id"] for e in log.read(stream, types={"dice.roll"})] == [e1["id"], e3["id"]]
    assert log.read(stream, limit=1) == [e1]
    assert e1["schemaVersion"] == 1 and e1["ts"].endswith("Z")

    files = list((tmp_path / stream / "events").iterdir())
    assert len(files) == 1 and files[0].suffix == ".jsonl"


def test_events_skip_partial_lines(tmp_path: Path) -> None:
    log = EventLog(tmp_path)
    e1 = log.append("c", "dice.roll")
    file = next((tmp_path / "c" / "events").iterdir())
    with open(file, "a", encoding="utf-8") as f:
        f.write('{"id": "truncat')
    assert log.read("c") == [e1]


def test_events_missing_stream_is_empty(tmp_path: Path) -> None:
    assert EventLog(tmp_path).read("nothing/here") == []


# --- libraries ---------------------------------------------------------------------------------


def test_create_and_open_library(tmp_path: Path) -> None:
    root = tmp_path / "My Library"
    lib = create_library(root, " Forgotten Shores ")
    assert lib.name == "Forgotten Shores" and len(lib.id) == 26
    info = json.loads((root / "library.json").read_text(encoding="utf-8"))
    assert info["kind"] == "library" and info["app"] == "waystone"

    again = open_library(root)
    assert (again.id, again.name) == (lib.id, lib.name)


def test_create_refuses_non_empty_folder(tmp_path: Path) -> None:
    (tmp_path / "file.txt").write_text("x", encoding="utf-8")
    with pytest.raises(InvalidLibrary):
        create_library(tmp_path, "X")


def test_open_refuses_non_library(tmp_path: Path) -> None:
    with pytest.raises(InvalidLibrary):
        open_library(tmp_path)
    (tmp_path / "library.json").write_bytes(encode_json({"kind": "other", "schemaVersion": 1}))
    with pytest.raises(InvalidLibrary):
        open_library(tmp_path)


def test_library_path_must_be_absolute() -> None:
    with pytest.raises(InvalidLibrary):
        create_library("relative/path", "X")


def test_revision_is_content_hash() -> None:
    assert revision(b"a") == revision(b"a") != revision(b"b")


def test_paths_longer_than_windows_max_path_work(tmp_path: Path) -> None:
    # Deep library folders (OneDrive) + nested world/campaign folders exceed 260 characters (#13).
    deep = tmp_path / ("d" * 60) / ("e" * 60)
    library = create_library(deep / "library", "Deep")
    names = ("world-folder", "campaigns", "a-campaign")
    folder = "/".join(f"{name}-{new_ulid()}" for name in names)
    rel = f"worlds/{folder}/campaign-notes/{'n' * 40}.json"
    assert len(str(library.root / rel)) > 260

    doc = {"kind": "note", "schemaVersion": 1, "text": "deep"}
    rev = library.documents.write(rel, doc, None)
    assert library.documents.read(rel).data == doc
    assert [d.path for d in library.documents.list("worlds")] == [rel]
    library.documents.write(rel, {**doc, "text": "deeper"}, rev)
    stream = rel.rsplit("/", 1)[0]
    library.events.append(stream, "roll", {"total": 20})
    assert [e["type"] for e in library.events.read(stream)] == ["roll"]
    assert find_conflict_copies(library.root) == []
    library.documents.delete(rel, ANY_REV)
    assert library.documents.list("worlds") == []


@pytest.mark.skipif(os.name != "nt", reason="extended-length paths are Windows-only")
@pytest.mark.parametrize(
    ("plain", "long"),
    [
        (r"C:\Users\me\OneDrive\Waystone", r"\\?\C:\Users\me\OneDrive\Waystone"),
        (r"\\server\share\Waystone", r"\\?\UNC\server\share\Waystone"),
    ],
)
def test_long_path_round_trip(plain: str, long: str) -> None:
    assert str(long_path(Path(plain))) == long
    assert str(long_path(Path(long))) == long  # idempotent
    assert str(plain_path(Path(long))) == plain
    assert long_path(Path("relative")) == Path("relative")


def test_events_newest_first_reads_only_what_it_needs(tmp_path: Path) -> None:
    lib = create_library(tmp_path / "lib", "Events")
    folder = tmp_path / "lib" / "c" / "events"
    folder.mkdir(parents=True)
    # Two older months, written by hand (ids sort by time like ULIDs do).
    (folder / "2026-10.jsonl").write_text(
        "".join(
            json.dumps({"id": f"A{i:02}", "type": "roll", "data": {"n": i}}) + "\n"
            for i in range(3)
        ),
        encoding="utf-8",
    )
    (folder / "2026-11.jsonl").write_text(
        "".join(
            json.dumps({"id": f"B{i:02}", "type": "roll", "data": {"n": 10 + i}}) + "\n"
            for i in range(3)
        )
        + json.dumps({"id": "B99", "type": "level.up", "data": {}})
        + "\n",
        encoding="utf-8",
    )
    newest = lib.events.read("c", types={"roll"}, limit=4, last=True)
    assert [e["id"] for e in newest] == ["A02", "B00", "B01", "B02"]  # oldest first
    assert [e["id"] for e in lib.events.read("c", types={"roll"}, limit=2)] == ["A00", "A01"]

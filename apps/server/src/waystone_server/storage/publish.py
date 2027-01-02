"""Publish a player view: a read-only copy of what the DM shares with players (PLANNING.md §6.4).

A UI-only "hidden" flag is no protection when players can open the DM's folder, so the player
view is a separate library holding only what players may see:
- documents marked `visibility: "players"` (worlds, campaigns, characters, NPCs...) whose parent
  world and campaign are visible too, plus the players (real people) of visible campaigns;
- homebrew entries (`packs/`, ADR 0008) marked `visibility: "players"`; they are DM-only by default;
- with only the fields each kind shares (`_FIELDS`): no DM notes, NPC stat blocks or session
  plans, and no entry marked DM only at any depth (links, pins, objectives...);
- the pictures (`worlds/<world>/assets/`) that shared documents use, and no others;
- never event logs, the trash or conflict copies.

The target is either an empty folder or an earlier player view *of the same library*; publishing
never writes anywhere else. Within it, documents no longer shared are removed: the player view is
always regenerable from the DM library, so this is the one place where removal isn't trash.
"""

import contextlib
import json
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import Any

from .atomic import atomic_write_bytes, encode_json
from .documents import ANY_REV, DocumentStore
from .errors import InvalidLibrary, StorageError
from .library import LIBRARY_FILE, Library, create_library
from .paths import ASSET_PATH, long_path, resolve_in, to_rel
from .schemas import core_migrations, core_schemas

_WORLD = re.compile(r"^worlds/([^/]+)/world\.json$")
# A mention in Markdown text: @[Label](kind:ULID) (same format as the UI's Markdown renderer).
_MENTION = re.compile(r"@\[([^\]\n]{1,200})\]\(([a-z]{2,16}):([0-9A-HJKMNP-TV-Z]{26})\)")
_CAMPAIGN = re.compile(r"^worlds/([^/]+)/campaigns/([^/]+)/campaign\.json$")
_PLAYER = re.compile(r"^worlds/([^/]+)/campaigns/([^/]+)/players/[^/]+\.json$")
_IN_CAMPAIGN = re.compile(r"^worlds/([^/]+)/campaigns/([^/]+)/")
_IN_WORLD = re.compile(r"^worlds/([^/]+)/")
_IN_PACKS = re.compile(r"^packs/")
# Top-level folders of a library that the player view may contain.
_PUBLISHED_FOLDERS = ("worlds", "packs")

# Every field of every kind that can be published is one or the other (a test checks the schemas):
# what players see, and what stays with the DM even when the document is shared. A field in
# neither, or a kind not listed, never reaches the player view.
_COMMON = ("kind", "schemaVersion", "id", "name", "tags", "visibility", "createdAt", "updatedAt")
# DM notes everywhere; `ext` (extension data) because nothing says what it holds.
_DM_COMMON = ("dmNotes", "ext")
# Homebrew (ADR 0008): game content, all of it shared once the DM shares the entry.
_HOMEBREW = (
    "kind",
    "schemaVersion",
    "key",
    "name",
    "source",
    "visibility",
    "createdAt",
    "updatedAt",
)

_FIELDS: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    "world": ((*_COMMON, "summary", "description", "links"), _DM_COMMON),
    "campaign": (
        (*_COMMON, "worldId", "system", "status", "summary", "description", "levelRange", "tone")
        + ("themes", "involves", "playerIds", "startDate", "inWorldDate", "clock")
        + ("partyLocationId", "advancement", "stash", "links"),
        (*_DM_COMMON, "secrets"),  # the party learns them in play
    ),
    "character": (
        (*_COMMON, "campaignId", "playerId", "system", "build", "state", "details", "links")
        + ("xp", "xpHistory"),
        _DM_COMMON,
    ),
    "player": (
        ("kind", "schemaVersion", "id", "name", "pronouns", "active", "createdAt", "updatedAt"),
        _DM_COMMON,
    ),
    "npc": (
        (*_COMMON, "worldId", "category", "summary", "picture", "description", "attitude", "status")
        + ("location", "locationId", "faction", "factionId", "links"),
        # Players meet Captain Vex, not her stat block.
        (*_DM_COMMON, "stats", "source"),
    ),
    "location": (
        (*_COMMON, "worldId", "type", "parentId", "summary", "picture", "description", "links"),
        (*_DM_COMMON, "readAloud"),  # read out when they arrive, not before
    ),
    "faction": (
        (*_COMMON, "worldId", "summary", "goals", "description", "attitude", "leaderId")
        + ("headquartersId", "links"),
        _DM_COMMON,
    ),
    "lore": ((*_COMMON, "worldId", "category", "summary", "description", "links"), _DM_COMMON),
    "map": (
        (*_COMMON, "worldId", "locationId", "summary", "picture", "drawing", "scale", "areas")
        + ("pins", "labels", "placement", "order"),
        _DM_COMMON,
    ),
    "quest": (
        (*_COMMON, "campaignId", "status", "summary", "description", "giverId", "locationIds")
        + ("objectives", "rewards", "links"),
        _DM_COMMON,
    ),
    "encounter": (
        (*_COMMON, "campaignId", "summary", "locationId", "status", "monsters", "treasure")
        + ("xp", "found", "outcome"),
        _DM_COMMON,
    ),
    "session": (
        (*_COMMON, "campaignId", "number", "date", "startedAt", "endedAt", "attendance", "recap"),
        # The fight (monsters' HP, the turn order) and the DM's plan for the session.
        (*_DM_COMMON, "fight", "scenes", "threads", "checklist", "awarded", "xpAwarded"),
    ),
    "dnd5e.background": (
        (*_HOMEBREW, "description", "abilityScores", "feat", "skills", "tool", "equipment"),
        ("ext",),
    ),
    "dnd5e.class": (
        (*_HOMEBREW, "description", "coreTraits", "asLevel1Character", "asMulticlassCharacter")
        + ("featuresTable", "featuresIntro", "rules", "features", "subclasses", "optionLists"),
        ("ext",),
    ),
    "dnd5e.feat": (
        (
            *_HOMEBREW,
            "description",
            "category",
            "prerequisite",
            "rules",
            "repeatable",
            "repeatableText",
        ),
        ("ext",),
    ),
    "dnd5e.item": (
        (*_HOMEBREW, "description", "category", "cost", "weight", "weapon", "armor", "tool")
        + ("ammunition", "mount", "vessel", "poison", "service"),
        ("ext",),
    ),
    "dnd5e.magic-item": (
        (*_HOMEBREW, "description", "metaText", "category", "subtype", "rarityText", "rarities")
        + ("attunement", "rules", "statBlocks"),
        ("ext",),
    ),
    "dnd5e.monster": (
        (*_HOMEBREW, "group", "meta", "armorClass", "initiative", "hitPoints", "speed")
        + ("abilities", "skills", "resistances", "vulnerabilities", "immunities", "gear")
        + ("languages", "senses", "challenge", "traits", "actions", "bonusActions", "reactions")
        + ("legendaryActions",),
        ("ext",),
    ),
    "dnd5e.species": (
        (*_HOMEBREW, "description", "creatureType", "size", "speed", "traits", "rules"),
        ("ext",),
    ),
    "dnd5e.spell": (
        (
            *_HOMEBREW,
            "description",
            "level",
            "school",
            "classes",
            "castingTime",
            "range",
            "components",
        )
        + ("duration", "higherLevels", "cantripUpgrade", "statBlocks"),
        ("ext",),
    ),
    "dnd5e.subclass": (
        (*_HOMEBREW, "description", "class", "tagline", "features"),
        ("ext",),
    ),
}


# Fields that hold one other document's id.
_REFERENCE_FIELDS = (
    "parentId",
    "locationId",
    "giverId",
    "factionId",
    "leaderId",
    "headquartersId",
    "partyLocationId",
)


class PublishRefused(StorageError):
    code = "publish_refused"
    status = 409


@dataclass(frozen=True)
class PublishResult:
    folder: str
    published_at: str
    published: int  # documents in the player view
    removed: int  # documents taken out of the player view since last time
    hidden: int  # documents left out because they (or a parent) are DM-only

    def to_json(self) -> dict[str, Any]:
        return {
            "folder": self.folder,
            "publishedAt": self.published_at,
            "published": self.published,
            "removed": self.removed,
            "hidden": self.hidden,
        }


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def player_copy(doc: dict[str, Any]) -> dict[str, Any] | None:
    """The document as players see it, or None when its kind can't be published."""
    fields = _FIELDS.get(str(doc.get("kind", "")))
    if fields is None:
        return None
    shared = set(fields[0])
    return {k: _drop_dm_only(_covered(k, v)) for k, v in doc.items() if k in shared}


def _covered(field: str, value: Any) -> Any:
    """A DM-only item in the party stash shows players its cover name ("a carved wand"), if any."""
    if field != "stash" or not isinstance(value, dict) or not isinstance(value.get("items"), list):
        return value
    items = []
    for item in value["items"]:
        if isinstance(item, dict) and item.get("visibility") == "dm" and item.get("cover"):
            keep = ("id", "quantity", "carriedBy", "carrier")
            item = {**{k: item[k] for k in keep if k in item}, "name": item["cover"]}
        elif isinstance(item, dict):
            item = {k: v for k, v in item.items() if k != "cover"}
        items.append(item)
    return {**value, "items": items}


def _drop_dm_only(value: Any) -> Any:
    """Leave out every entry marked DM only, at any depth: a map's pins, a quest's rewards..."""
    if isinstance(value, list):
        return [_drop_dm_only(v) for v in value if not _is_dm_only(v)]
    if isinstance(value, dict):
        return {k: _drop_dm_only(v) for k, v in value.items() if not _is_dm_only(v)}
    return value


def _is_dm_only(value: Any) -> bool:
    return isinstance(value, dict) and value.get("visibility") == "dm"


def drop_hidden_refs(doc: dict[str, Any], shared_ids: set[str]) -> dict[str, Any]:
    """Remove references to documents that aren't in the player view, so they leak nothing."""
    out = dict(doc)
    for field in _REFERENCE_FIELDS:
        if field in out and out[field] not in shared_ids:
            del out[field]
    if isinstance(out.get("locationIds"), list):
        out["locationIds"] = [i for i in out["locationIds"] if i in shared_ids]
    # A map placed on a hidden map stands on its own in the player view.
    placement = out.get("placement")
    if isinstance(placement, dict) and placement.get("mapId") not in shared_ids:
        del out["placement"]
    # A map's pin or area linked to something hidden stays, without the link.
    for field in ("pins", "areas"):
        if isinstance(out.get(field), list):
            out[field] = [
                {k: v for k, v in item.items() if k != "link"}
                if isinstance(item, dict)
                and isinstance(item.get("link"), dict)
                and item["link"].get("id") not in shared_ids
                else item
                for item in out[field]
            ]
    involves = out.get("involves")
    if isinstance(involves, dict):
        out["involves"] = {
            k: [i for i in v if i in shared_ids] if isinstance(v, list) else v
            for k, v in involves.items()
        }
    return _unlink_hidden_mentions(out, shared_ids)


def _unlink_hidden_mentions(value: Any, shared_ids: set[str]) -> Any:
    """@[Label](kind:id) mentions of hidden documents become their plain label."""
    if isinstance(value, str):
        if "@[" not in value:
            return value
        return _MENTION.sub(lambda m: m.group(0) if m.group(3) in shared_ids else m.group(1), value)
    if isinstance(value, list):
        return [_unlink_hidden_mentions(v, shared_ids) for v in value]
    if isinstance(value, dict):
        return {k: _unlink_hidden_mentions(v, shared_ids) for k, v in value.items()}
    return value


def _check_target(source: Library, target: Path) -> Path:
    target = target.expanduser()
    if not target.is_absolute():
        raise PublishRefused(f"The player view folder must be a full path: {target}")
    target = target.resolve()
    root = source.root.resolve()
    if target == root or target.is_relative_to(root) or root.is_relative_to(target):
        raise PublishRefused("The player view must be a separate folder, outside the library")
    if (target / LIBRARY_FILE).is_file():
        try:
            info = json.loads((target / LIBRARY_FILE).read_bytes())
        except (OSError, json.JSONDecodeError):
            raise PublishRefused(f"{target} holds an unreadable {LIBRARY_FILE}") from None
        view = info.get("playerView") if isinstance(info, dict) else None
        if not isinstance(view, dict) or view.get("sourceId") != source.id:
            raise PublishRefused(
                f"{target} is a library, but not this library's player view; choose another folder"
            )
    elif target.exists() and (not target.is_dir() or any(target.iterdir())):
        raise PublishRefused(f"{target} isn't empty; choose an empty folder for the player view")
    return target


def publish_player_view(source: Library, folder: str | Path) -> PublishResult:
    if source.read_only is not None:
        raise PublishRefused("Only a DM library that can be edited can publish a player view")
    target = _check_target(source, Path(folder))
    now = _now()
    marker = {"sourceId": source.id, "publishedAt": now}

    if not (target / LIBRARY_FILE).is_file():
        try:
            create_library(target, f"{source.name} (player view)", player_view=marker)
        except InvalidLibrary as e:
            raise PublishRefused(str(e)) from None
    # Written directly: the player view opens read-only for everyone else.
    store = DocumentStore(target, core_migrations(), core_schemas())

    # Pass 1: what's visible, including parents.
    docs: dict[str, dict[str, Any]] = {}
    for info in (i for folder in _PUBLISHED_FOLDERS for i in source.documents.list(folder)):
        try:
            stored = source.documents.read(info.path)
        except StorageError:
            continue  # unreadable or mid-sync: it stays out until it can be read
        if not stored.read_only:
            docs[info.path] = stored.data
    visible = {p for p, d in docs.items() if d.get("visibility") == "players"}
    worlds = {m.group(1) for p in visible if (m := _WORLD.match(p))}
    campaigns = {
        (m.group(1), m.group(2))
        for p in visible
        if (m := _CAMPAIGN.match(p)) and m.group(1) in worlds
    }

    def shared(path: str, doc: dict[str, Any]) -> bool:
        if (m := _WORLD.match(path)) is not None:
            return m.group(1) in worlds
        if (m := _IN_CAMPAIGN.match(path)) is not None:
            in_visible_campaign = (m.group(1), m.group(2)) in campaigns
            # Players (real people) have no visibility of their own: they show with their campaign.
            return in_visible_campaign and (_PLAYER.match(path) is not None or path in visible)
        if (m := _IN_WORLD.match(path)) is not None:
            return m.group(1) in worlds and path in visible
        if _IN_PACKS.match(path) is not None:
            return path in visible
        return False

    copies = {p: player_copy(d) for p, d in docs.items() if shared(p, d)}
    published = {p: d for p, d in copies.items() if d is not None}
    shared_ids = {str(d["id"]) for d in published.values() if "id" in d}
    published = {p: drop_hidden_refs(d, shared_ids) for p, d in published.items()}

    # Pass 2: write what changed (unchanged files are left alone, so sync tools stay quiet).
    for path, doc in published.items():
        full = long_path(resolve_in(target, PurePosixPath(path)))
        with contextlib.suppress(FileNotFoundError):
            if full.read_bytes() == encode_json(doc):
                continue
        store.write(path, doc, ANY_REV)

    # Pictures: those the shared documents use (a picture changes only by getting a new path).
    pictures = set().union(*(_pictures_in(d) for d in published.values())) if published else set()
    for rel in pictures:
        src = long_path(resolve_in(source.root, PurePosixPath(rel)))
        dst = long_path(resolve_in(target, PurePosixPath(rel)))
        if src.is_file() and not (dst.is_file() and dst.stat().st_size == src.stat().st_size):
            atomic_write_bytes(dst, src.read_bytes())

    # Pass 3: take out what is no longer shared.
    removed = 0
    for full in long_path(target / "worlds").glob("*/assets/*"):
        if full.is_file() and to_rel(target, full) not in pictures:
            full.unlink(missing_ok=True)
    for info in (i for folder in _PUBLISHED_FOLDERS for i in store.list(folder)):
        if info.path not in published:
            long_path(resolve_in(target, PurePosixPath(info.path))).unlink(missing_ok=True)
            removed += 1
    for folder in _PUBLISHED_FOLDERS:
        _remove_empty_dirs(target / folder)

    library_file = store.read(LIBRARY_FILE)
    store.write(LIBRARY_FILE, {**library_file.data, "playerView": marker}, library_file.rev)
    return PublishResult(str(target), now, len(published), removed, len(docs) - len(published))


def _pictures_in(value: Any) -> set[str]:
    """The pictures a document uses: every string in it that is a picture's path."""
    if isinstance(value, str):
        return {value} if ASSET_PATH.match(value) else set()
    if isinstance(value, list):
        return set().union(*(_pictures_in(v) for v in value)) if value else set()
    if isinstance(value, dict):
        return set().union(*(_pictures_in(v) for v in value.values())) if value else set()
    return set()


def _remove_empty_dirs(folder: Path) -> None:
    folder = long_path(folder)
    if not folder.is_dir():
        return
    for d in sorted(
        (p for p in folder.rglob("*") if p.is_dir()), key=lambda p: len(p.parts), reverse=True
    ):
        with contextlib.suppress(OSError):
            d.rmdir()  # only succeeds when empty

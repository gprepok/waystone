"""Publish a player view: a read-only copy of what the DM shares with players (PLANNING.md §6.4).

A UI-only "hidden" flag is no protection when players can open the DM's folder, so the player
view is a separate library holding only what players may see:
- documents marked `visibility: "players"` (worlds, campaigns, characters, NPCs...) whose parent
  world and campaign are visible too, plus the players (real people) of visible campaigns;
- homebrew entries (`packs/`, ADR 0008) marked `visibility: "players"`; they are DM-only by default;
- without DM notes, DM-only links, and NPC stat blocks (players meet Captain Vex, not her HP);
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

# Fields of these kinds that stay with the DM even when the document is shared.
_DM_ONLY_FIELDS: dict[str, tuple[str, ...]] = {
    "npc": ("stats", "source"),
    "campaign": ("secrets",),  # the party learns them in play
    "location": ("readAloud",),  # read out when they arrive, not before
    # The fight (monsters' HP, the turn order) and the DM's plan for the session.
    "session": ("fight", "scenes", "threads", "checklist", "awarded"),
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


def player_copy(doc: dict[str, Any]) -> dict[str, Any]:
    """The document as players see it."""
    out = {
        k: v
        for k, v in doc.items()
        if k != "dmNotes" and k not in _DM_ONLY_FIELDS.get(doc.get("kind", ""), ())
    }
    # Lists whose entries carry their own visibility: links, a quest's objectives and rewards, an
    # encounter's treasure, and a map's pins, labels and areas.
    for field in ("links", "objectives", "rewards", "treasure", "pins", "labels", "areas"):
        if isinstance(out.get(field), list):
            out[field] = [
                entry
                for entry in out[field]
                if not (isinstance(entry, dict) and entry.get("visibility") == "dm")
            ]
    return out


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
    # A map's pin linked to something hidden stays a pin, without the link.
    if isinstance(out.get("pins"), list):
        out["pins"] = [
            {k: v for k, v in pin.items() if k != "link"}
            if isinstance(pin, dict)
            and isinstance(pin.get("link"), dict)
            and pin["link"].get("id") not in shared_ids
            else pin
            for pin in out["pins"]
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

    published = {p: player_copy(d) for p, d in docs.items() if shared(p, d)}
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

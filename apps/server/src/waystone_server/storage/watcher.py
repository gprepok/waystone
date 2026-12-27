"""Watch the open library for changes made outside this process (sync tools, other apps)."""

import asyncio
import contextlib
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

from watchfiles import Change, awatch

from .atomic import is_temp_file, revision
from .conflicts import conflict_original
from .paths import NON_DOCUMENT_DIRS, TRASH_DIR, long_path, to_rel

_CHANGE_NAMES = {Change.added: "added", Change.modified: "modified", Change.deleted: "deleted"}


class ChangeHub:
    """Fan-out of change events to every connected UI (one queue per subscriber)."""

    def __init__(self) -> None:
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()

    @contextlib.asynccontextmanager
    async def subscribe(self) -> AsyncIterator[asyncio.Queue[dict[str, Any]]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=1000)
        self._subscribers.add(queue)
        try:
            yield queue
        finally:
            self._subscribers.discard(queue)

    def publish(self, event: dict[str, Any]) -> None:
        for queue in self._subscribers:
            with contextlib.suppress(asyncio.QueueFull):  # a stalled client shouldn't block others
                queue.put_nowait(event)


def _relevant(root: Path, full: Path) -> bool:
    try:
        rel = full.relative_to(root)
    except ValueError:
        return False
    return (
        bool(rel.parts)
        and rel.parts[0] not in NON_DOCUMENT_DIRS
        and not is_temp_file(full)
        and full.suffix in (".json", ".jsonl")
    )


def describe_change(root: Path, change: Change, full: Path) -> dict[str, Any] | None:
    """Turn a raw file-system change into the event sent to the UI (None = ignore)."""
    if not _relevant(root, full):
        return None
    event: dict[str, Any] = {
        "type": _CHANGE_NAMES[change],
        "path": full.relative_to(root).as_posix(),
    }
    if change != Change.deleted:
        try:
            event["rev"] = revision(long_path(full).read_bytes())
        except (FileNotFoundError, IsADirectoryError, PermissionError):
            return None  # gone again, or still locked by the sync tool (a later event follows)
        original = conflict_original(full)
        if original is not None:
            event["conflictWith"] = to_rel(root, original)
    return event


def settle(changes: set[tuple[Change, str]]) -> list[tuple[Change, Path]]:
    """One change per file, by the state it is in now, in path order.

    A batch can hold several changes to one file in no particular order: an atomic save on
    Windows (write a temp file, then replace the original) reports the file as both added and
    deleted. Reporting "deleted" for a file that is there would make the UI drop it, so what
    counts is whether the file exists once the batch is over.
    """
    by_path: dict[str, set[Change]] = {}
    for change, raw_path in changes:
        by_path.setdefault(raw_path, set()).add(change)
    out: list[tuple[Change, Path]] = []
    for raw_path in sorted(by_path):
        kinds, full = by_path[raw_path], Path(raw_path)
        if long_path(full).is_file():
            out.append((Change.added if kinds == {Change.added} else Change.modified, full))
        else:
            out.append((Change.deleted, full))
    return out


async def watch_library(root: Path, hub: ChangeHub, stop: asyncio.Event) -> None:
    # Our own writes are reported too; the UI ignores events whose `rev` it already has.
    async for changes in awatch(root, stop_event=stop, debounce=200, recursive=True):
        trash_changed = False
        for change, full in settle(changes):
            event = describe_change(root, change, full)
            if event is not None:
                hub.publish(event)
            trash_changed = trash_changed or _in_trash(root, full)
        if trash_changed:  # e.g. something deleted or restored on another device
            hub.publish({"type": "trash-changed"})


def _in_trash(root: Path, full: Path) -> bool:
    try:
        return full.relative_to(root).parts[:1] == (TRASH_DIR,)
    except ValueError:
        return False

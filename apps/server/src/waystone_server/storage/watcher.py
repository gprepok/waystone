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


async def watch_library(root: Path, hub: ChangeHub, stop: asyncio.Event) -> None:
    # Our own writes are reported too; the UI ignores events whose `rev` it already has.
    async for changes in awatch(root, stop_event=stop, debounce=200, recursive=True):
        trash_changed = False
        for change, raw_path in sorted(changes, key=lambda c: c[1]):
            event = describe_change(root, change, Path(raw_path))
            if event is not None:
                hub.publish(event)
            trash_changed = trash_changed or _in_trash(root, Path(raw_path))
        if trash_changed:  # e.g. something deleted or restored on another device
            hub.publish({"type": "trash-changed"})


def _in_trash(root: Path, full: Path) -> bool:
    try:
        return full.relative_to(root).parts[:1] == (TRASH_DIR,)
    except ValueError:
        return False

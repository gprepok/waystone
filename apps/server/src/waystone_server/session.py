"""Holds the currently open library and its file watcher for the lifetime of the server."""

import asyncio
import contextlib
import logging
from pathlib import Path

from .settings import Settings
from .storage import ChangeHub, Library, create_library, open_library, watch_library
from .storage import library as library_format
from .storage.errors import NoLibraryOpen, StorageError
from .storage.snapshots import Snapshot, SnapshotStore, upgrade_library

log = logging.getLogger(__name__)


class Session:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.hub = ChangeHub()
        self._library: Library | None = None
        self._stop: asyncio.Event | None = None
        self._watcher: asyncio.Task[None] | None = None
        self.snapshots = SnapshotStore(settings.snapshots)

    @property
    def library(self) -> Library:
        if self._library is None:
            raise NoLibraryOpen()
        return self._library

    @property
    def library_or_none(self) -> Library | None:
        return self._library

    async def open(self, path: str | Path) -> Library:
        library = await asyncio.to_thread(open_library, path)
        await self._activate(library)
        return library

    async def reopen_last(self) -> Library | None:
        """Reopen the most recently used library, if it is still there (opening never writes).

        Anything wrong with it (moved, deleted, not a library any more) just leaves no library
        open: the UI then offers to open or create one.
        """
        recent = self.settings.recent_libraries()
        if not recent:
            return None
        try:
            return await self.open(recent[0]["path"])
        except (StorageError, OSError) as e:
            log.info("Not reopening %s: %s", recent[0]["path"], e)
            return None

    async def create(self, path: str | Path, name: str) -> Library:
        library = await asyncio.to_thread(create_library, path, name)
        await self._activate(library)
        return library

    async def upgrade(self) -> tuple[Library, Snapshot]:
        """Snapshot the open older-format library, upgrade it, and open it again."""
        library = self.library
        snapshot = await asyncio.to_thread(
            upgrade_library, library, self.snapshots, library_format.LIBRARY_FORMAT_VERSION
        )
        return await self.open(library.root), snapshot

    async def restore(self, snapshot_id: str) -> tuple[Library, Snapshot]:
        """Put the open library back as it was in a snapshot (after snapshotting it as it is)."""
        library = self.library
        await self.close()  # no watcher reporting each file as it's put back
        try:
            before = await asyncio.to_thread(self.snapshots.restore, library, snapshot_id)
        finally:
            reopened = await self.open(library.root)
        return reopened, before

    async def close(self) -> None:
        if self._stop is not None:
            self._stop.set()
        if self._watcher is not None:
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await asyncio.wait_for(self._watcher, timeout=5)
        was_open = self._library is not None
        self._library, self._stop, self._watcher = None, None, None
        if was_open:
            self.hub.publish({"type": "library-closed"})

    async def _activate(self, library: Library) -> None:
        await self.close()
        self._library = library
        self._stop = asyncio.Event()
        self._watcher = asyncio.create_task(watch_library(library.root, self.hub, self._stop))
        await asyncio.to_thread(self.settings.remember_library, library.root, library.name)
        self.hub.publish({"type": "library-opened", "id": library.id})

"""Append-only event log (rolls, level-ups, combat results...) for later statistics.

A stream is a library folder (usually a campaign). Events go to `<stream>/events/YYYY-MM.jsonl`,
one JSON object per line. Monthly files keep each file small and sync conflicts rare.
"""

import json
import os
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from .errors import InvalidDocument, LibraryReadOnly
from .ids import MonotonicUlids
from .paths import long_path, resolve_in, validate_rel_path

EVENT_SCHEMA_VERSION = 1
EVENTS_DIR = "events"


class EventLog:
    def __init__(self, root: Path) -> None:
        self.root = root
        self._lock = threading.Lock()
        self._ids = MonotonicUlids()
        self.read_only: str | None = None  # see DocumentStore.read_only

    def _dir(self, stream: str) -> Path:
        return long_path(resolve_in(self.root, validate_rel_path(stream)) / EVENTS_DIR)

    def append(self, stream: str, type_: str, data: dict[str, Any] | None = None) -> dict[str, Any]:
        if self.read_only is not None:
            raise LibraryReadOnly(self.read_only)
        if not type_ or not isinstance(type_, str):
            raise InvalidDocument("An event needs a 'type'")
        folder = self._dir(stream)
        # Id generation and the append share one lock, so file order always matches id order.
        with self._lock:
            now = datetime.now(UTC)
            event = {
                "id": self._ids(int(now.timestamp() * 1000)),
                "ts": now.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                "type": type_,
                "schemaVersion": EVENT_SCHEMA_VERSION,
                "data": data or {},
            }
            line = json.dumps(event, ensure_ascii=False, separators=(",", ":")) + "\n"
            folder.mkdir(parents=True, exist_ok=True)
            with open(folder / f"{now:%Y-%m}.jsonl", "a", encoding="utf-8", newline="\n") as f:
                f.write(line)
                f.flush()
                os.fsync(f.fileno())
        return event

    def read(
        self, stream: str, *, after: str | None = None, types: set[str] | None = None,
        limit: int = 1000, last: bool = False,
    ) -> list[dict[str, Any]]:  # fmt: skip
        """Events in chronological order. `after` is an event id (ids sort by time).

        `last` gives the newest `limit` events instead of the oldest (a roll history, say);
        monthly files are then read newest first, so old months are only opened when needed.
        """
        folder = self._dir(stream)
        if not folder.is_dir():
            return []
        files = sorted(folder.glob("[0-9][0-9][0-9][0-9]-[0-9][0-9].jsonl"), reverse=last)
        out: list[dict[str, Any]] = []
        for file in files:
            if after and file.stem < _month_of(after):
                continue
            with open(file, encoding="utf-8") as f:
                for line in f:
                    try:
                        event = json.loads(line)
                    except json.JSONDecodeError:
                        continue  # partial line from a crash or an in-progress sync
                    if after and event.get("id", "") <= after:
                        continue
                    if types and event.get("type") not in types:
                        continue
                    out.append(event)
            if last and len(out) >= limit:
                break  # older months can't be among the newest
        out.sort(key=lambda e: e.get("id", ""))
        return out[-limit:] if last else out[:limit]


def _month_of(ulid: str) -> str:
    """YYYY-MM of a ULID's timestamp, to skip whole files older than `after`."""
    alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
    try:
        ms = 0
        for ch in ulid[:10]:
            ms = ms * 32 + alphabet.index(ch)
        return f"{datetime.fromtimestamp(ms / 1000, UTC):%Y-%m}"
    except (ValueError, OverflowError, OSError):
        return "0000-00"

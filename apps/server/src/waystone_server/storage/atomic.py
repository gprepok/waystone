"""Crash- and sync-safe file writes."""

import contextlib
import hashlib
import json
import os
import time
from pathlib import Path
from typing import Any

from .ids import new_ulid

TEMP_SUFFIX = ".tmp"
# Windows: OneDrive, antivirus or search indexing can hold a file open for a moment.
_REPLACE_RETRIES = (0.02, 0.05, 0.1, 0.25, 0.5, 1.0)


def is_temp_file(path: Path) -> bool:
    return path.name.startswith(".") and path.name.endswith(TEMP_SUFFIX)


def atomic_write_bytes(path: Path, data: bytes) -> None:
    """Write via a temp file in the same folder + rename, so readers never see a partial file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{new_ulid()}{TEMP_SUFFIX}")
    try:
        with open(tmp, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        for delay in (*_REPLACE_RETRIES, None):
            try:
                os.replace(tmp, path)
                return
            except PermissionError:
                if delay is None:
                    raise
                time.sleep(delay)
    finally:
        with contextlib.suppress(FileNotFoundError):
            tmp.unlink()


def encode_json(data: Any) -> bytes:
    """Stable, human-readable, diff-friendly JSON encoding used for every document."""
    return (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def revision(content: bytes) -> str:
    """Content hash: unlike mtime, it doesn't change when a sync tool merely touches the file."""
    return hashlib.sha256(content).hexdigest()[:16]

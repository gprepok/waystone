"""Per-user app settings (not per-library), e.g. recently opened libraries."""

import json
import os
from pathlib import Path
from typing import Any

from platformdirs import user_config_dir, user_data_dir

from .storage.atomic import atomic_write_bytes, encode_json

MAX_RECENT = 10


def config_dir() -> Path:
    override = os.environ.get("WAYSTONE_CONFIG_DIR")
    return Path(override) if override else Path(user_config_dir("Waystone", appauthor=False))


def snapshots_dir() -> Path:
    """Library snapshots (storage/snapshots.py): on this device, never in a synced folder."""
    override = os.environ.get("WAYSTONE_CONFIG_DIR")
    if override:
        return Path(override) / "snapshots"
    return Path(user_data_dir("Waystone", appauthor=False, roaming=False)) / "snapshots"


class Settings:
    def __init__(self, directory: Path | None = None) -> None:
        self.file = (directory or config_dir()) / "settings.json"
        # Kept with the settings when they're somewhere chosen (tests, a second instance).
        self.snapshots = directory / "snapshots" if directory else snapshots_dir()

    def _load(self) -> dict[str, Any]:
        try:
            data = json.loads(self.file.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except (FileNotFoundError, json.JSONDecodeError):
            return {}

    def recent_libraries(self) -> list[dict[str, str]]:
        recent = self._load().get("recentLibraries", [])
        return [r for r in recent if isinstance(r, dict) and "path" in r]

    def remember_library(self, path: Path, name: str) -> None:
        data = self._load()
        recent = [r for r in self.recent_libraries() if r["path"] != str(path)]
        data["recentLibraries"] = [{"path": str(path), "name": name}, *recent][:MAX_RECENT]
        atomic_write_bytes(self.file, encode_json(data))

    def publish_target(self, library_id: str) -> dict[str, str] | None:
        """Where this device last published a library's player view: {folder, publishedAt}."""
        target = self._load().get("publishTargets", {}).get(library_id)
        return target if isinstance(target, dict) and "folder" in target else None

    def remember_publish(self, library_id: str, folder: Path, published_at: str) -> None:
        # Per device, not in the library: the same OneDrive folder has a different path elsewhere.
        data = self._load()
        targets = data.get("publishTargets") if isinstance(data.get("publishTargets"), dict) else {}
        targets[library_id] = {"folder": str(folder), "publishedAt": published_at}
        data["publishTargets"] = targets
        atomic_write_bytes(self.file, encode_json(data))

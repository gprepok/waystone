"""Per-user app settings (not per-library), e.g. recently opened libraries."""

import json
import os
from pathlib import Path
from typing import Any

from platformdirs import user_config_dir

from .storage.atomic import atomic_write_bytes, encode_json

MAX_RECENT = 10


def config_dir() -> Path:
    override = os.environ.get("WAYSTONE_CONFIG_DIR")
    return Path(override) if override else Path(user_config_dir("Waystone", appauthor=False))


class Settings:
    def __init__(self, directory: Path | None = None) -> None:
        self.file = (directory or config_dir()) / "settings.json"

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

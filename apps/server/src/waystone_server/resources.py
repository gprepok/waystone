"""Locate files shipped with the app: inside the PyInstaller bundle, or in a source checkout."""

import sys
from pathlib import Path


def _bundle_dir() -> Path | None:
    return Path(sys._MEIPASS) if getattr(sys, "frozen", False) else None


def _repo_root() -> Path:
    return Path(__file__).resolve().parents[4]  # apps/server/src/waystone_server/x.py -> repo


def web_dist_dir() -> Path | None:
    bundle = _bundle_dir()
    path = bundle / "web" if bundle else _repo_root() / "apps" / "web" / "dist"
    return path if path.is_dir() else None


def schema_dir() -> Path:
    bundle = _bundle_dir()
    return bundle / "schemas" if bundle else _repo_root() / "packages" / "schema" / "schemas"

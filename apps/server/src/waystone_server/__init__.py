"""Waystone local server: serves the web UI and owns all file-system access."""

from importlib.metadata import PackageNotFoundError, version

try:
    __version__ = version("waystone")
except PackageNotFoundError:  # e.g. running from a PyInstaller bundle without dist metadata
    __version__ = "0.0.1"

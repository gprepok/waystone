"""Desktop integration for the installed app: single instance, tray icon, file logging.

- One Waystone per user: a second launch finds the running one (via `instance.json` in the
  user config folder) and just opens the browser at it.
- No console window in the installed app, so a tray icon offers "Open Waystone" and "Quit".
- A named mutex lets the installer notice a running Waystone and ask the user to close it.
"""

import contextlib
import json
import logging
import os
import sys
import urllib.request
from collections.abc import Callable
from pathlib import Path
from typing import Any

from platformdirs import user_log_dir

from .settings import config_dir

APP_MUTEX = "WaystoneAppMutex"  # must match AppMutex in packaging/windows/waystone.iss
_mutex_handle: Any = None


def instance_file() -> Path:
    return config_dir() / "instance.json"


def running_instance_url() -> str | None:
    """URL of a Waystone already running for this user, if it answers its health check."""
    try:
        info = json.loads(instance_file().read_text(encoding="utf-8"))
        url = info["url"]
        with urllib.request.urlopen(f"{url}api/health", timeout=1) as res:  # noqa: S310 (localhost)
            if json.load(res).get("app") == "waystone":
                return url
    except (OSError, ValueError, KeyError):
        pass
    return None


def register_instance(url: str) -> None:
    path = instance_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"url": url, "pid": os.getpid()}), encoding="utf-8")


def unregister_instance() -> None:
    with contextlib.suppress(OSError):
        info = json.loads(instance_file().read_text(encoding="utf-8"))
        if info.get("pid") == os.getpid():
            instance_file().unlink()


def hold_app_mutex() -> None:
    """Windows: create the named mutex the installer checks (kept for the process lifetime)."""
    global _mutex_handle
    if sys.platform == "win32":
        import ctypes

        _mutex_handle = ctypes.windll.kernel32.CreateMutexW(None, False, APP_MUTEX)


def configure_file_logging() -> Path | None:
    """A windowed app has no console: send logs to a file in the user log folder."""
    if sys.stderr is not None and sys.stdout is not None:
        return None
    log_dir = Path(user_log_dir("Waystone", appauthor=False))
    log_dir.mkdir(parents=True, exist_ok=True)
    log_file = log_dir / "waystone.log"
    logging.basicConfig(
        filename=log_file,
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    return log_file


def tray_image():
    """The waystone glyph for the tray, drawn with Pillow (same artwork as the app icon)."""
    from .icon import draw_icon

    return draw_icon(64)


def run_tray(open_app: Callable[[], None], quit_app: Callable[[], None], title: str) -> None:
    """Show the tray icon and block until "Quit" is chosen."""
    import pystray

    def on_quit(icon: pystray.Icon) -> None:
        quit_app()
        icon.stop()

    icon = pystray.Icon(
        "waystone",
        tray_image(),
        title,
        menu=pystray.Menu(
            pystray.MenuItem("Open Waystone", lambda _icon: open_app(), default=True),
            pystray.MenuItem("Quit Waystone", on_quit),
        ),
    )
    icon.run()

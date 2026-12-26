"""Launcher: start the local server on 127.0.0.1 and open the UI in the default browser."""

import argparse
import socket
import sys
import threading
import webbrowser
from pathlib import Path

import uvicorn

from . import __version__
from .app import create_app

DEV_PORT = 47800  # must match DEV_SERVER_PORT in apps/web/vite.config.ts
HOST = "127.0.0.1"  # never bind to the network; LAN mode is a later, explicit feature


def find_static_dir() -> Path | None:
    """Locate the built web UI: inside the PyInstaller bundle, or apps/web/dist in a checkout."""
    if getattr(sys, "frozen", False):
        return Path(sys._MEIPASS) / "web"
    checkout = Path(__file__).resolve().parents[4] / "apps" / "web" / "dist"
    return checkout if checkout.is_dir() else None


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind((HOST, 0))
        return s.getsockname()[1]


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="waystone", description="Run the Waystone app.")
    parser.add_argument("--port", type=int, help="port to listen on (default: a free port)")
    parser.add_argument("--dev", action="store_true", help=f"API only on port {DEV_PORT} for Vite")
    parser.add_argument("--no-browser", action="store_true", help="don't open a browser window")
    parser.add_argument("--version", action="version", version=f"waystone {__version__}")
    args = parser.parse_args(argv)

    port = args.port or (DEV_PORT if args.dev else free_port())
    app = create_app(None if args.dev else find_static_dir())
    url = f"http://{HOST}:{port}/"

    config = uvicorn.Config(app, host=HOST, port=port, log_level="info")
    server = uvicorn.Server(config)

    if not args.no_browser and not args.dev:

        def open_when_ready() -> None:
            while not server.started:
                if server.should_exit:
                    return
                threading.Event().wait(0.05)
            webbrowser.open(url)

        threading.Thread(target=open_when_ready, daemon=True).start()

    print(f"Waystone {__version__} running at {url}  (close this window or press Ctrl+C to quit)")
    server.run()


if __name__ == "__main__":
    main()

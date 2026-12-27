"""Launcher: start the local server on 127.0.0.1 and open the UI in the default browser.

The installed app runs windowed with a tray icon ("Open Waystone" / "Quit Waystone"); from a
terminal (or with --no-tray) it runs in the console and stops with Ctrl+C.
"""

import argparse
import logging
import socket
import sys
import threading
import webbrowser

import uvicorn

from . import __version__, desktop
from .app import create_app
from .resources import web_dist_dir

DEV_PORT = 47800  # must match DEV_SERVER_PORT in apps/web/vite.config.ts
HOST = "127.0.0.1"  # never bind to the network; LAN mode is a later, explicit feature

log = logging.getLogger("waystone")


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind((HOST, 0))
        return s.getsockname()[1]


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="waystone", description="Run the Waystone app.")
    parser.add_argument("--port", type=int, help="port to listen on (default: a free port)")
    parser.add_argument("--dev", action="store_true", help=f"API only on port {DEV_PORT} for Vite")
    parser.add_argument("--no-browser", action="store_true", help="don't open a browser window")
    parser.add_argument(
        "--tray",
        action=argparse.BooleanOptionalAction,
        default=None,
        help="show a tray icon (default: on when there is no console, i.e. the installed app)",
    )
    parser.add_argument("--version", action="version", version=f"waystone {__version__}")
    args = parser.parse_args(argv)

    log_file = desktop.configure_file_logging()
    use_tray = args.tray if args.tray is not None else log_file is not None

    if not args.dev and args.port is None and (url := desktop.running_instance_url()):
        # Already running for this user: just bring it up.
        if not args.no_browser:
            webbrowser.open(url)
        return

    port = args.port or (DEV_PORT if args.dev else free_port())
    app = create_app(None if args.dev else web_dist_dir())
    url = f"http://{HOST}:{port}/"
    # log_config=None: no console handlers, which would fail in a windowed app.
    config = uvicorn.Config(
        app,
        host=HOST,
        port=port,
        log_level="info",
        log_config=None if log_file else uvicorn.config.LOGGING_CONFIG,
    )
    server = uvicorn.Server(config)

    def open_app() -> None:
        webbrowser.open(url)

    def when_started() -> None:
        while not server.started:
            if server.should_exit:
                return
            threading.Event().wait(0.05)
        if not args.dev:
            desktop.register_instance(url)
        if not args.no_browser and not args.dev:
            open_app()

    threading.Thread(target=when_started, daemon=True).start()
    desktop.hold_app_mutex()
    log.info("Waystone %s running at %s", __version__, url)
    try:
        if use_tray:
            thread = threading.Thread(target=server.run, daemon=True)
            thread.start()

            def quit_app() -> None:
                server.should_exit = True

            desktop.run_tray(open_app, quit_app, f"Waystone {__version__}")
            thread.join(timeout=10)
        else:
            if sys.stdout is not None:
                print(f"Waystone {__version__} running at {url}  (press Ctrl+C to quit)")
            server.run()
    finally:
        desktop.unregister_instance()


if __name__ == "__main__":
    main()

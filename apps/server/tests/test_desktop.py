import json
import os
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from waystone_server import desktop
from waystone_server.icon import draw_icon, write_ico


@pytest.fixture(autouse=True)
def config_dir(tmp_path, monkeypatch):
    monkeypatch.setenv("WAYSTONE_CONFIG_DIR", str(tmp_path / "config"))
    return tmp_path / "config"


@pytest.fixture
def health_server():
    """A stand-in for a running Waystone that answers /api/health."""
    body = json.dumps({"app": "waystone"}).encode()

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200 if self.path == "/api/health" else 404)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}/"
    server.shutdown()


def test_no_instance_file_means_not_running():
    assert desktop.running_instance_url() is None


def test_registered_instance_is_found(health_server, config_dir):
    desktop.register_instance(health_server)
    assert json.loads((config_dir / "instance.json").read_text())["pid"] == os.getpid()
    assert desktop.running_instance_url() == health_server


def test_stale_instance_file_is_ignored(config_dir):
    config_dir.mkdir(parents=True)
    # Nothing listens here any more (e.g. the app crashed): don't trust the file.
    (config_dir / "instance.json").write_text(json.dumps({"url": "http://127.0.0.1:9/", "pid": 1}))
    assert desktop.running_instance_url() is None


def test_corrupt_instance_file_is_ignored(config_dir):
    config_dir.mkdir(parents=True)
    (config_dir / "instance.json").write_text("{not json")
    assert desktop.running_instance_url() is None


def test_unregister_removes_only_our_own_file(config_dir):
    desktop.register_instance("http://127.0.0.1:1/")
    desktop.unregister_instance()
    assert not (config_dir / "instance.json").exists()

    # Another process's registration is left alone.
    (config_dir / "instance.json").write_text(json.dumps({"url": "x", "pid": os.getpid() + 1}))
    desktop.unregister_instance()
    assert (config_dir / "instance.json").exists()


def test_console_run_keeps_console_logging():
    assert desktop.configure_file_logging() is None


def test_icon_sizes(tmp_path):
    img = draw_icon(64)
    assert img.size == (64, 64)
    assert img.mode == "RGBA"
    assert img.getpixel((0, 0))[3] == 0  # transparent corner
    assert img.getpixel((32, 40))[3] == 255  # solid stone

    ico = write_ico(tmp_path / "out" / "waystone.ico")
    assert ico.read_bytes()[:4] == b"\x00\x00\x01\x00"  # ICO header

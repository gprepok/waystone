from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from waystone_server import __version__
from waystone_server.app import create_app


@pytest.fixture
def static_dir(tmp_path: Path) -> Path:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html>index</html>", encoding="utf-8")
    (tmp_path / "assets" / "app.js").write_text("console.log(1)", encoding="utf-8")
    (tmp_path / "favicon.svg").write_text("<svg/>", encoding="utf-8")
    return tmp_path


def test_health() -> None:
    client = TestClient(create_app())
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "app": "waystone", "version": __version__}


def test_serves_index_and_assets(static_dir: Path) -> None:
    client = TestClient(create_app(static_dir))
    assert client.get("/").text == "<html>index</html>"
    assert client.get("/assets/app.js").text == "console.log(1)"
    assert client.get("/favicon.svg").text == "<svg/>"


def test_spa_fallback_for_client_routes(static_dir: Path) -> None:
    client = TestClient(create_app(static_dir))
    assert client.get("/campaigns/123").text == "<html>index</html>"


def test_no_path_traversal(static_dir: Path) -> None:
    secret = static_dir.parent / "secret.txt"
    secret.write_text("secret", encoding="utf-8")
    client = TestClient(create_app(static_dir))
    assert "secret" not in client.get("/..%2Fsecret.txt").text


def test_unknown_api_route_is_404_not_index(static_dir: Path) -> None:
    client = TestClient(create_app(static_dir))
    assert client.get("/api/nope").status_code == 404

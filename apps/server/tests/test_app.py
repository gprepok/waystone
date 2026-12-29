from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from waystone_server import __version__
from waystone_server.app import create_app
from waystone_server.settings import Settings


@pytest.fixture
def static_dir(tmp_path: Path) -> Path:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html>index</html>", encoding="utf-8")
    (tmp_path / "assets" / "app.js").write_text("console.log(1)", encoding="utf-8")
    (tmp_path / "favicon.svg").write_text("<svg/>", encoding="utf-8")
    return tmp_path


def test_health() -> None:
    client = TestClient(base_url="http://127.0.0.1", app=create_app())
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "app": "waystone", "version": __version__}


def test_serves_index_and_assets(static_dir: Path) -> None:
    client = TestClient(base_url="http://127.0.0.1", app=create_app(static_dir))
    assert client.get("/").text == "<html>index</html>"
    assert client.get("/assets/app.js").text == "console.log(1)"
    assert client.get("/favicon.svg").text == "<svg/>"


def test_spa_fallback_for_client_routes(static_dir: Path) -> None:
    client = TestClient(base_url="http://127.0.0.1", app=create_app(static_dir))
    assert client.get("/campaigns/123").text == "<html>index</html>"


def test_no_path_traversal(static_dir: Path) -> None:
    secret = static_dir.parent / "secret.txt"
    secret.write_text("secret", encoding="utf-8")
    client = TestClient(base_url="http://127.0.0.1", app=create_app(static_dir))
    assert "secret" not in client.get("/..%2Fsecret.txt").text
    # Nor an absolute path, a drive, or backslashes: all answered with the app's page.
    absolute = secret.resolve().as_posix()
    backslashed = absolute.replace("/", "%5C")
    for path in (f"/{absolute}", f"//{absolute}", f"/{backslashed}", "/..%5Csecret.txt"):
        res = client.get(path)
        assert "secret" not in res.text, path
        assert res.text == "<html>index</html>", path


def test_unknown_api_route_is_404_not_index(static_dir: Path) -> None:
    client = TestClient(base_url="http://127.0.0.1", app=create_app(static_dir))
    assert client.get("/api/nope").status_code == 404


def test_only_this_computer_may_use_the_api(tmp_path: Path) -> None:
    """DNS rebinding: a web page that points its own domain at 127.0.0.1 gets nothing."""
    with TestClient(
        base_url="http://127.0.0.1",
        app=create_app(settings=Settings(tmp_path / "config"), reopen_last=False),
    ) as c:
        assert c.get("/api/health").status_code == 200
        for host in ("localhost:5173", "127.0.0.1:47821", "[::1]:8000", "LOCALHOST"):
            assert c.get("/api/health", headers={"host": host}).status_code == 200, host
        for host in (
            "evil.example",
            "evil.example:47821",
            "127.0.0.1.evil.example",
            "localhost.evil.example:80",
        ):
            r = c.get("/api/library", headers={"host": host})
            assert r.status_code == 403, host
            assert r.json()["error"] == "forbidden"


def test_changes_only_from_waystones_own_pages(tmp_path: Path) -> None:
    """Another site may not make the browser close the library, restore from the trash or upload."""
    with TestClient(
        base_url="http://127.0.0.1",
        app=create_app(settings=Settings(tmp_path / "config"), reopen_last=False),
    ) as c:
        host = {"host": "127.0.0.1:47821"}
        # Waystone's own page (and, in development, Vite's page proxied through).
        assert (
            c.post(
                "/api/library/close", headers={**host, "origin": "http://127.0.0.1:47821"}
            ).status_code
            == 204
        )
        assert (
            c.post(
                "/api/library/close",
                headers={"host": "localhost:5173", "origin": "http://localhost:5173"},
            ).status_code
            == 204
        )
        # Tools and scripts send no Origin.
        assert c.post("/api/library/close", headers=host).status_code == 204
        # Another page: another site, or another program's page on this computer.
        for origin in ("https://evil.example", "http://localhost:3000", "null"):
            r = c.post("/api/library/close", headers={**host, "origin": origin})
            assert r.status_code == 403, origin
        assert (
            c.post(
                "/api/library/close", headers={**host, "sec-fetch-site": "cross-site"}
            ).status_code
            == 403
        )
        # Reading is still fine from the page's own requests.
        assert (
            c.get("/api/health", headers={**host, "origin": "https://evil.example"}).status_code
            == 200
        )

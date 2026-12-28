import gzip
import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from waystone_server.app import create_app
from waystone_server.packs import PackRegistry
from waystone_server.resources import content_dir
from waystone_server.settings import Settings


@pytest.fixture(scope="module")
def packs() -> PackRegistry:
    return PackRegistry(content_dir())


@pytest.fixture
def client(tmp_path: Path, packs: PackRegistry) -> Iterator[TestClient]:
    with TestClient(
        base_url="http://127.0.0.1",
        app=create_app(settings=Settings(tmp_path / "config"), packs=packs),
    ) as c:
        yield c


def test_lists_the_srd_with_its_attribution(client: TestClient) -> None:
    [srd] = client.get("/api/packs").json()
    assert srd["id"] == "srd-5.2" and srd["license"] == "CC-BY-4.0"
    assert srd["attribution"].startswith("This work includes material from the System Reference")
    assert srd["kinds"]["spells"] == 339 and srd["kinds"]["monsters"] == 330


def test_index_covers_every_entry_with_facets(client: TestClient, packs: PackRegistry) -> None:
    index = client.get("/api/packs/srd-5.2/index").json()
    pack = packs.get("srd-5.2")
    assert len(index) == sum(len(pack.entries(k)) for k in pack.kinds)
    assert len({e["key"] for e in index}) == len(index)  # keys are unique
    by_key = {e["key"]: e for e in index}
    fireball = by_key["srd-5.2:spell:fireball"]
    assert (
        fireball["kind"] == "spells"
        and fireball["level"] == 3
        and fireball["school"] == "Evocation"
    )
    dragon = by_key["srd-5.2:monster:adult-red-dragon"]
    assert dragon["cr"] == "17" and dragon["type"] == "Dragon"
    assert "description" not in fireball  # the index stays small


def test_kind_files_are_compressed_and_revalidated(client: TestClient) -> None:
    res = client.get("/api/packs/srd-5.2/kinds/monsters", headers={"Accept-Encoding": "gzip"})
    assert res.status_code == 200 and res.headers["content-encoding"] == "gzip"
    assert len(res.json()) == 330  # the client decompresses transparently
    etag = res.headers["etag"]
    again = client.get("/api/packs/srd-5.2/kinds/monsters", headers={"If-None-Match": etag})
    assert again.status_code == 304


def test_unknown_pack_or_kind(client: TestClient) -> None:
    assert client.get("/api/packs/nope/index").status_code == 404
    assert client.get("/api/packs/srd-5.2/kinds/pack").status_code == 404
    assert client.get("/api/packs/srd-5.2/kinds/source").status_code == 404


def test_payload_gzip_round_trip(packs: PackRegistry) -> None:
    payload = packs.get("srd-5.2").kind_payload("feats")
    assert json.loads(gzip.decompress(payload.gzipped)) == json.loads(payload.raw)


def test_no_content_folder_means_no_packs(tmp_path: Path) -> None:
    assert PackRegistry(tmp_path / "missing").packs == {}
    assert PackRegistry(None).packs == {}

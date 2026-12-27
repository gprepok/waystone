"""Rules content packs shipped with the app (PLANNING.md §6.1), such as the SRD 5.2.1.

A pack is a folder with `pack.json` plus one JSON file per kind of entry (`spells.json`, ...), each
a list of entries with a stable `key` (e.g. `srd-5.2:spell:fireball`). Packs are read-only. The UI
first loads a small search index of every entry, then whole kinds only when it needs them.
"""

import gzip
import hashlib
import json
import threading
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .storage.errors import NotFound

PACK_FILE = "pack.json"
# Files in a pack folder that are not lists of entries.
_NOT_ENTRIES = {PACK_FILE, "source.json"}


@dataclass(frozen=True)
class Payload:
    """A JSON response body, kept ready in plain and gzip form."""

    raw: bytes
    gzipped: bytes
    etag: str

    @classmethod
    def of(cls, raw: bytes) -> "Payload":
        return cls(raw, gzip.compress(raw, 6, mtime=0), hashlib.sha256(raw).hexdigest()[:16])


def _get(entry: dict[str, Any], *path: str) -> Any:
    value: Any = entry
    for key in path:
        if not isinstance(value, dict):
            return None
        value = value.get(key)
    return value


# What the index keeps of each entry, by entry kind: enough to filter lists and show a subtitle.
_FACETS: dict[str, Callable[[dict[str, Any]], dict[str, Any]]] = {
    "dnd5e.spell": lambda e: {
        "level": e.get("level"),
        "school": e.get("school"),
        "classes": e.get("classes"),
        "ritual": _get(e, "castingTime", "ritual"),
        "concentration": _get(e, "duration", "concentration"),
    },
    "dnd5e.monster": lambda e: {
        "cr": _get(e, "challenge", "rating"),
        "type": _get(e, "meta", "type"),
        "sizes": _get(e, "meta", "sizes"),
        "group": e.get("group"),
    },
    "dnd5e.item": lambda e: {
        "category": e.get("category"),
        "subcategory": _get(e, "weapon", "category") or _get(e, "armor", "category"),
        "cost": _get(e, "cost", "text"),
    },
    "dnd5e.magic-item": lambda e: {
        "category": e.get("category"),
        "rarity": e.get("rarityText"),
        "attunement": _get(e, "attunement", "required"),
    },
    "dnd5e.class": lambda e: {"hitDie": _get(e, "coreTraits", "hitPointDie", "die")},
    "dnd5e.subclass": lambda e: {"class": e.get("class"), "tagline": e.get("tagline")},
    "dnd5e.species": lambda e: {"creatureType": e.get("creatureType")},
    "dnd5e.feat": lambda e: {"category": e.get("category")},
    "dnd5e.rule": lambda e: {"tags": e.get("tags")},
    "dnd5e.reference": lambda e: {"chapter": e.get("chapter")},
    "dnd5e.trap": lambda e: {"severity": e.get("severityText")},
    "dnd5e.weapon-property": lambda e: {"type": e.get("type")},
}


class Pack:
    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.meta: dict[str, Any] = json.loads((folder / PACK_FILE).read_bytes())
        self.id: str = self.meta["id"]
        # Kind = file stem, e.g. "spells", "magic-items".
        self.kinds = sorted(p.stem for p in folder.glob("*.json") if p.name not in _NOT_ENTRIES)
        self._cache: dict[str, Payload] = {}
        self._lock = threading.Lock()

    def entries(self, kind: str) -> list[dict[str, Any]]:
        return json.loads(self.kind_payload(kind).raw)

    def kind_payload(self, kind: str) -> Payload:
        if kind not in self.kinds:
            raise NotFound(f"Pack {self.id} has no {kind}")
        with self._lock:
            if kind not in self._cache:
                self._cache[kind] = Payload.of((self.folder / f"{kind}.json").read_bytes())
            return self._cache[kind]

    def index_payload(self) -> Payload:
        with self._lock:
            cached = self._cache.get("")
        if cached is not None:
            return cached
        index = []
        for kind in self.kinds:
            for entry in self.entries(kind):
                facets = _FACETS.get(str(entry.get("kind")), lambda _: {})(entry)
                index.append(
                    {
                        "key": entry["key"],
                        "kind": kind,
                        "name": entry["name"],
                        **{k: v for k, v in facets.items() if v not in (None, [], "")},
                    }
                )
        payload = Payload.of(json.dumps(index, ensure_ascii=False, separators=(",", ":")).encode())
        with self._lock:
            self._cache[""] = payload
        return payload

    def info(self) -> dict[str, Any]:
        keep = ("id", "name", "system", "source", "license", "licenseUrl", "attribution")
        return {
            **{k: self.meta[k] for k in keep if k in self.meta},
            "kinds": {kind: len(self.entries(kind)) for kind in self.kinds},
        }


class PackRegistry:
    """The packs in a content folder (`content/<pack>/pack.json`), loaded lazily."""

    def __init__(self, content_dir: Path | None) -> None:
        self.packs: dict[str, Pack] = {}
        if content_dir is not None and content_dir.is_dir():
            for pack_file in sorted(content_dir.glob(f"*/{PACK_FILE}")):
                pack = Pack(pack_file.parent)
                self.packs[pack.id] = pack

    def get(self, pack_id: str) -> Pack:
        try:
            return self.packs[pack_id]
        except KeyError:
            raise NotFound(f"No content pack {pack_id}") from None

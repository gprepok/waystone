"""Add this release's migration fixtures (PLANNING.md §6.5, issue #3).

    pnpm fixtures:add <path to a library>

Copies the library (without its `.waystone/` cache) to
`packages/schema/fixtures/<version>/library/`, where <version> is this Waystone's version.
One document of each kind gets data in `ext` that no Waystone knows, so the tests can check
every later version keeps fields it doesn't recognise.
`MANIFEST.sha256` freezes the set: a released set is never edited (tests/test_fixtures.py checks).

Use a library that has every kind of document (the demo library does); the tests also check that.
"""

import argparse
import hashlib
import json
import shutil
import sys
from pathlib import Path

from waystone_server import __version__
from waystone_server.storage.atomic import encode_json, is_temp_file
from waystone_server.storage.paths import CACHE_DIR

REPO = Path(__file__).resolve().parents[3]
FIXTURES = REPO / "packages" / "schema" / "fixtures"
# Unknown to every Waystone: must survive opening, migrating and upgrading untouched.
UNKNOWN = {"fixtures": {"keepMe": [1, "two", {"nested": True}], "note": "unknown to Waystone"}}


def manifest(folder: Path) -> str:
    lines = []
    for path in sorted(p for p in (folder / "library").rglob("*") if p.is_file()):
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        lines.append(f"{digest}  {path.relative_to(folder).as_posix()}")
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("library", type=Path, help="the library to copy (e.g. the demo library)")
    parser.add_argument(
        "--version", default=__version__, help=f"fixture set name (default {__version__})"
    )
    parser.add_argument(
        "--replace", action="store_true", help="replace an unreleased version's set"
    )
    args = parser.parse_args()

    source = args.library.resolve()
    if not (source / "library.json").is_file():
        print(f"Not a Waystone library: {source}", file=sys.stderr)
        return 1
    target = FIXTURES / args.version
    if target.exists():
        if not args.replace:
            print(f"{target} exists: a released fixture set is never changed.", file=sys.stderr)
            return 1
        shutil.rmtree(target)

    library = target / "library"
    kinds_marked: set[str] = set()
    for full in sorted(source.rglob("*")):
        rel = full.relative_to(source)
        if rel.parts[0] == CACHE_DIR or not full.is_file() or is_temp_file(full):
            continue
        dest = library / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        data = full.read_bytes()
        if full.suffix == ".json" and rel.parts[0] != ".trash":
            doc = json.loads(data)
            kind = doc.get("kind")
            if isinstance(kind, str) and kind != "library" and kind not in kinds_marked:
                doc["ext"] = {**doc.get("ext", {}), **UNKNOWN}
                kinds_marked.add(kind)
                data = encode_json(doc)
        dest.write_bytes(data)

    (target / "MANIFEST.sha256").write_text(manifest(target), encoding="utf-8", newline="\n")
    files = sum(1 for p in library.rglob("*") if p.is_file())
    marked = len(kinds_marked)
    print(f"Fixtures for {args.version}: {files} files, ext in {marked} kinds -> {target}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

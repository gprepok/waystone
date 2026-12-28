"""Pictures in the library (PLANNING.md Phase 3b, M1): maps, portraits, and later handouts.

Each picture is a file `worlds/<world>/assets/<ULID>.<ext>` beside the world's documents, so it
syncs and is backed up with them, and goes to the trash with its world. Documents refer to it by
that path. Only PNG, JPEG and WebP are accepted, checked by decoding the picture rather than
trusting its name or type. A picture is never changed once stored (a new picture gets a new id),
which keeps sync tools quiet and lets the app cache it for good.

Showing a large picture small (a map zoomed out, a thumbnail) uses a smaller copy, made the first
time it is asked for and kept in the regenerable cache `.waystone/assets/`.
"""

import io
import warnings
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import Any

from PIL import Image

from .atomic import atomic_write_bytes
from .documents import DocumentStore
from .errors import InvalidDocument, LibraryReadOnly, NotFound
from .ids import new_ulid
from .paths import ASSET_PATH, CACHE_DIR, long_path, resolve_in, validate_rel_path

MAX_ASSET_BYTES = 40 * 1024 * 1024
MAX_SIDE = 16384  # pixels, either way
MAX_PIXELS = 160_000_000  # e.g. 16000 × 10000: large printed maps, not decompression bombs
# Widths of the smaller copies; a picture is shown at the smallest one at least as wide as asked.
VARIANT_WIDTHS = (256, 1024, 2048)

_FORMATS = {
    "PNG": ("png", "image/png"),
    "JPEG": ("jpg", "image/jpeg"),
    "WEBP": ("webp", "image/webp"),
}
CONTENT_TYPES = {ext: ctype for ext, ctype in _FORMATS.values()}


@dataclass(frozen=True)
class AssetInfo:
    path: str
    width: int
    height: int
    size: int
    content_type: str

    def to_json(self) -> dict[str, Any]:
        return {
            "path": self.path,
            "width": self.width,
            "height": self.height,
            "size": self.size,
            "contentType": self.content_type,
        }


def inspect_picture(data: bytes) -> tuple[str, int, int]:
    """(extension, width, height) of a PNG, JPEG or WebP picture; refuses anything else."""
    if len(data) > MAX_ASSET_BYTES:
        raise InvalidDocument(f"Pictures can be up to {MAX_ASSET_BYTES // (1024 * 1024)} MB")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as img:
                fmt, (width, height) = img.format, img.size
                if fmt not in _FORMATS:
                    raise InvalidDocument("Pictures must be PNG, JPEG or WebP")
                if max(width, height) > MAX_SIDE or width * height > MAX_PIXELS:
                    raise InvalidDocument(f"Pictures can be up to {MAX_SIDE} pixels wide or high")
                img.verify()  # a truncated or corrupt file fails here
    except InvalidDocument:
        raise
    except (Image.DecompressionBombWarning, Image.DecompressionBombError):
        raise InvalidDocument("That picture is too large") from None
    except Exception:  # Pillow raises many kinds for files that aren't pictures
        raise InvalidDocument("That file isn't a picture Waystone can read") from None
    return _FORMATS[fmt][0], width, height


class AssetStore:
    def __init__(self, root: Path, store: DocumentStore) -> None:
        self.root = root
        self.store = store  # for its read-only state

    def put(self, world: str, data: bytes) -> AssetInfo:
        """Store a picture in `world` (its folder, e.g. 'worlds/sunken-01AR...')."""
        if self.store.read_only is not None:
            raise LibraryReadOnly(self.store.read_only)
        rel_world = validate_rel_path(world)
        if len(rel_world.parts) != 2 or rel_world.parts[0] != "worlds":
            raise InvalidDocument(f"{world} isn't a world's folder")
        if not long_path(resolve_in(self.root, rel_world / "world.json")).is_file():
            raise NotFound(f"{world} not found")
        ext, width, height = inspect_picture(data)
        rel = f"{world}/assets/{new_ulid()}.{ext}"
        atomic_write_bytes(long_path(resolve_in(self.root, PurePosixPath(rel))), data)
        return AssetInfo(rel, width, height, len(data), CONTENT_TYPES[ext])

    def file(self, rel: str) -> Path:
        if ASSET_PATH.match(rel) is None:
            raise NotFound(f"{rel} isn't a picture")
        full = long_path(resolve_in(self.root, validate_rel_path(rel)))
        if not full.is_file():
            raise NotFound(f"{rel} not found")
        return full

    def variant(self, rel: str, width: int | None = None) -> tuple[Path, str]:
        """The picture to send for showing it `width` pixels wide: a smaller copy, or itself."""
        full = self.file(rel)
        ext = rel.rsplit(".", 1)[1]
        if width is None:
            return full, CONTENT_TYPES[ext]
        target = next((w for w in VARIANT_WIDTHS if w >= width), None)
        if target is None:
            return full, CONTENT_TYPES[ext]
        stat = full.stat()
        # Named by the original's size and time, so a picture restored over another never shows
        # the old copy (pictures don't change otherwise).
        name = f"{PurePosixPath(rel).stem}-{target}-{stat.st_size}-{stat.st_mtime_ns}.webp"
        cached = long_path(
            self.root / CACHE_DIR / "assets" / Path(*PurePosixPath(rel).parent.parts) / name
        )
        if cached.is_file():
            return cached, "image/webp"
        with Image.open(full) as img:
            if img.width <= target:
                return full, CONTENT_TYPES[ext]
            img.draft("RGB", (target, target * 16))  # JPEG: decode at a reduced size, much faster
            copy = img.convert("RGBA" if img.mode in ("RGBA", "LA", "P") else "RGB")
            copy.thumbnail((target, MAX_SIDE), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            copy.save(out, "WEBP", quality=82, method=4)
        atomic_write_bytes(cached, out.getvalue())
        return cached, "image/webp"

"""The Waystone glyph (a standing stone with a guiding rune), drawn with Pillow.

Used for the tray icon at runtime and, by packaging/build.py, for the .ico of the executable and
installer, so there's no binary artwork to keep in sync with apps/web/src/shell/Logo.tsx.
"""

from pathlib import Path

from PIL import Image, ImageDraw

ARCANE = (165, 133, 255, 255)  # --color-arcane
EMBER = (255, 183, 136, 255)  # --color-ember-ink
STONE_TOP, STONE_BOTTOM = (42, 47, 99), (21, 25, 56)  # gradient as in Logo.tsx


def draw_icon(size: int) -> Image.Image:
    # Draw at 4× and downsample for smooth edges at small sizes.
    s = size * 4
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))

    def p(x: float, y: float) -> tuple[float, float]:
        return (x / 32 * s, y / 32 * s)  # Logo.tsx uses a 32×32 viewBox

    stone = [p(16, 2.5), p(25, 9.5), p(22.5, 29.5), p(9.5, 29.5), p(7, 9.5)]
    gradient = Image.new("RGBA", (s, s))
    gd = ImageDraw.Draw(gradient)
    for y in range(s):
        t = y / (s - 1)
        color = tuple(round(a + (b - a) * t) for a, b in zip(STONE_TOP, STONE_BOTTOM, strict=True))
        gd.line([(0, y), (s, y)], fill=(*color, 255))
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).polygon(stone, fill=255)
    img.paste(gradient, (0, 0), mask)

    draw = ImageDraw.Draw(img)
    width = max(2, round(1.4 / 32 * s))
    draw.line([*stone, stone[0]], fill=ARCANE, width=width, joint="curve")
    rune = round(1.6 / 32 * s)
    draw.line([p(16, 7.5), p(16, 24.5)], fill=EMBER, width=rune)
    for top in (12, 18.5):
        draw.line([p(12, top), p(16, top + 3.2), p(20, top)], fill=EMBER, width=rune, joint="curve")
    return img.resize((size, size), Image.Resampling.LANCZOS)


def write_ico(path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    sizes = [16, 24, 32, 48, 64, 128, 256]
    draw_icon(256).save(path, format="ICO", sizes=[(n, n) for n in sizes])
    return path

"""Locate chapters and sections using the PDF's own bookmarks (table of contents)."""

from dataclasses import dataclass

from .layout import Line


@dataclass(frozen=True)
class Section:
    title: str
    level: int
    first_page: int
    last_page: int  # inclusive


def find_section(toc: list[tuple[int, str, int]], title: str, level: int | None = None) -> Section:
    """The section with this bookmark title, ending where the next same-or-higher entry begins.

    `level` picks between bookmarks with the same title ("Magic Items" is both a chapter and a
    section of "Equipment")."""
    for i, (lvl, t, page) in enumerate(toc):
        if t == title and (level is None or lvl == level):
            level = lvl
            end = next((p for lv, _, p in toc[i + 1 :] if lv <= level), None)
            # Bookmarks can point a page early (e.g. "Character Origins" → p82, printed on p83),
            # so include one extra page; lines_between() trims by heading text.
            return Section(title, level, page, end + 1 if end is not None else 10_000)
    raise KeyError(f"No bookmark titled {title!r}")


def lines_between(
    lines: list[Line],
    section: Section,
    start_title: str,
    stop_title: str | None,
    min_size: float = 12.0,
) -> list[Line]:
    """Lines from the heading `start_title` up to (not including) the heading `stop_title`.

    Sections can start and end mid-page, so the heading text is used to trim the page range.
    `min_size` restricts both headings (26 for chapters: "Equipment" is also a 12 pt heading
    inside the background rules).
    """
    pages = [ln for ln in lines if section.first_page <= ln.page <= section.last_page]
    start = next(i for i, ln in enumerate(pages) if _starts_heading(ln, start_title, min_size))
    stop = len(pages)
    if stop_title is not None:
        stop = next(
            (
                i
                for i, ln in enumerate(pages)
                if i > start and _starts_heading(ln, stop_title, min_size)
            ),
            stop,
        )
    return pages[start:stop]


def _starts_heading(line: Line, title: str, min_size: float = 12.0) -> bool:
    """True if `line` is a heading that is `title`, or its first part when the heading wraps
    ("Druid Subclass:" / "Circle of the Land")."""
    f = line.first
    if not (f.bold and f.size >= min_size):
        return False
    return line.text == title or (len(line.text) >= 8 and title.startswith(line.text))

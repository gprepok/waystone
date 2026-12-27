"""Locate chapters and sections using the PDF's own bookmarks (table of contents)."""

from dataclasses import dataclass

from .layout import Line


@dataclass(frozen=True)
class Section:
    title: str
    level: int
    first_page: int
    last_page: int  # inclusive


def find_section(toc: list[tuple[int, str, int]], title: str) -> Section:
    """The section with this bookmark title, ending where the next same-or-higher entry begins."""
    for i, (level, t, page) in enumerate(toc):
        if t == title:
            end = next((p for lv, _, p in toc[i + 1 :] if lv <= level), None)
            # The next section may start on the same page; lines_between() trims by heading.
            return Section(title, level, page, end if end is not None else 10_000)
    raise KeyError(f"No bookmark titled {title!r}")


def lines_between(lines: list[Line], section: Section, start_title: str, stop_title: str | None):
    """Lines from the heading `start_title` up to (not including) the heading `stop_title`.

    Sections can start and end mid-page, so the heading text is used to trim the page range.
    """
    pages = [ln for ln in lines if section.first_page <= ln.page <= section.last_page]
    start = next(i for i, ln in enumerate(pages) if ln.text == start_title)
    stop = len(pages)
    if stop_title is not None:
        stop = next(
            (i for i, ln in enumerate(pages) if i > start and _starts_heading(ln, stop_title)), stop
        )
    return pages[start:stop]


def _starts_heading(line: Line, title: str) -> bool:
    """True if `line` is a heading that is `title`, or its first part when the heading wraps
    ("Druid Subclass:" / "Circle of the Land")."""
    f = line.first
    if not (f.bold and f.size >= 12):
        return False
    return line.text == title or (len(line.text) >= 8 and title.startswith(line.text))

"""Read SRD tables into columns and rows.

Columns are anchored on the x positions of the bottom header row. Cells are assigned to the
nearest anchor, which also works for centred numbers ("1", "10", "+2"). Upper header rows either
complete a column name ("Proficiency" over "Bonus") or, when one label spans several columns
("——Spell Slots per Spell Level——"), become a group for them. A row whose first cell is empty
continues the previous row (wrapped cell text).
"""

import re
from dataclasses import dataclass, field

from .layout import Line, Span, is_table_header
from .text import Dehyphenator, table_to_markdown


@dataclass
class Table:
    title: str | None
    columns: list[str]
    groups: list[str | None]  # spanning header label per column, if any
    rows: list[list[str]]
    page: int
    italic_rows: list[bool] = field(default_factory=list)  # category rows ("Simple Melee Weapons")
    row_parts: list[int] = field(
        default_factory=list
    )  # 0, 1… when continued under a repeated header
    row_x: list[float] = field(default_factory=list)  # first cell position (indented sub-rows)

    def markdown(self) -> str:
        header = [
            f"{g} {c}".strip() if g else c for g, c in zip(self.groups, self.columns, strict=True)
        ]
        return table_to_markdown(self.title, header, self.rows)


def _visible(line: Line) -> list[Span]:
    return [s for s in line.spans if s.text.strip()]


def _nearest(anchors: list[float], x: float) -> int:
    return min(range(len(anchors)), key=lambda k: abs(anchors[k] - x))


def _column_of(anchors: list[float], x: float, tolerance: float = 10.0) -> int:
    """The rightmost column starting at or before `x`. Left-aligned text belongs to the column
    it starts in, however far it runs; centred numbers sit a little right of their header."""
    candidates = [k for k, ax in enumerate(anchors) if ax <= x + tolerance]
    return max(candidates) if candidates else 0


def _cluster(xs: list[float], tolerance: float = 15) -> list[float]:
    anchors: list[float] = []
    for x in sorted(xs):
        if not anchors or x - anchors[-1] > tolerance:
            anchors.append(x)
    return anchors


def _append(cell: str, text: str, dehyph: Dehyphenator) -> str:
    if not cell:
        return text
    if cell.endswith("-") and not dehyph.keep_hyphen(cell, text):
        return cell[:-1] + text
    if cell.endswith("-"):
        return cell + text
    return f"{cell} {text}"


def read_table(
    title: str | None, lines: list[Line], dehyph: Dehyphenator, *, key_value: bool = False
) -> Table:
    """`key_value`: a header-less label/value table ("Core Barbarian Traits"), whose labels are
    set in the header style and must not be read as header rows."""
    headers = []
    while not key_value and len(headers) < len(lines) and is_table_header(lines[len(headers)]):
        headers.append(lines[len(headers)])
    data = lines[len(headers) :]

    extents: list[tuple[float, float]] | None = None
    if headers:
        anchors = [s.x for s in _visible(headers[-1])]
        columns = [s.text.strip() for s in _visible(headers[-1])]
        extents = [(s.x, s.x1) for s in _visible(headers[-1])]
    elif key_value:
        first = _visible(data[0])
        anchors = [first[0].x, first[1].x if len(first) > 1 else first[0].x + 100]
        columns = ["", ""]
    else:
        anchors = _cluster([_visible(ln)[0].x for ln in data])
        columns = [""] * len(anchors)
    groups: list[str | None] = [None] * len(anchors)

    for upper in reversed(headers[:-1]):
        for span in _visible(upper):
            covered = [k for k, ax in enumerate(anchors) if span.x - 6 <= ax <= span.x1 + 6]
            label = span.text.strip().strip("—").strip()
            if len(covered) >= 2:
                for k in covered:
                    groups[k] = label
            else:
                k = _nearest(anchors, span.x)
                columns[k] = f"{label} {columns[k]}".strip()

    rows: list[list[str]] = []
    italic: list[bool] = []
    parts: list[int] = []
    row_x: list[float] = []
    part = 0
    for line in data:
        if is_table_header(line) and [s.text.strip() for s in _visible(line)] == columns:
            # The table continues in the next column or page under a repeated header.
            anchors = [s.x for s in _visible(line)]
            extents = [(s.x, s.x1) for s in _visible(line)]
            part += 1
            continue
        cells = [""] * len(anchors)
        visible = _visible(line)
        if len(visible) == 1 and visible[0].italic:
            cells[0] = visible[0].text  # a category row ("Medium Armor (…)") spans the table
        else:
            for span in line.spans:
                # Runs on one line join as printed (their own spaces): "Blur" + ", " + "Fog Cloud".
                k = _column_for(span, anchors, extents)
                cells[k] += span.text
        cells = [re.sub(r"\s+", " ", c).strip() for c in cells]
        # Wrapped text continues the previous row: the first cell is empty, or only the first
        # cell has text and it continues a sentence ("harmless yet terrifying…", "ter’s…").
        wrapped_first = (
            rows
            and cells[0]
            and not any(cells[1:])
            and (cells[0][0].islower() or rows[-1][0].endswith("-"))
        )
        if rows and (not cells[0] or wrapped_first):
            rows[-1] = [
                _append(a, b, dehyph) if b else a for a, b in zip(rows[-1], cells, strict=True)
            ]
        else:
            rows.append(cells)
            italic.append(all(s.italic for s in _visible(line)))
            parts.append(part)
            row_x.append(line.x)
    page = (headers or data)[0].page if (headers or data) else 0
    return Table(title, columns, groups, rows, page, italic, parts, row_x)


def _column_for(span: Span, anchors: list[float], extents: list[tuple[float, float]] | None) -> int:
    """The column whose header the run overlaps most (handles left-aligned text, centred
    numbers and right-aligned costs); runs overlapping no header, such as wrapped text far
    right of its column's header, go to the rightmost column starting at or before them."""
    if extents:
        overlaps = [max(0.0, min(span.x1, x1) - max(span.x, x0)) for x0, x1 in extents]
        best = max(range(len(overlaps)), key=lambda k: overlaps[k])
        if overlaps[best] > 0:
            return best
    return _column_of(anchors, span.x)

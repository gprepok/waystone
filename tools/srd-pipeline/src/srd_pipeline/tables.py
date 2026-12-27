"""Read SRD tables into columns and rows.

Columns are anchored on the x positions of the bottom header row. Cells are assigned to the
nearest anchor, which also works for centred numbers ("1", "10", "+2"). Upper header rows either
complete a column name ("Proficiency" over "Bonus") or, when one label spans several columns
("——Spell Slots per Spell Level——"), become a group for them. A row whose first cell is empty
continues the previous row (wrapped cell text).
"""

import re
from dataclasses import dataclass

from .layout import Line, Span, is_table_header
from .text import Dehyphenator, table_to_markdown


@dataclass
class Table:
    title: str | None
    columns: list[str]
    groups: list[str | None]  # spanning header label per column, if any
    rows: list[list[str]]
    page: int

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

    if headers:
        anchors = [s.x for s in _visible(headers[-1])]
        columns = [s.text.strip() for s in _visible(headers[-1])]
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
    for line in data:
        cells = [""] * len(anchors)
        for span in line.spans:
            # Runs on one line join as printed (their own spaces); "Blur" + ", " + "Fog Cloud".
            k = _column_of(anchors, span.x)
            cells[k] += span.text
        cells = [re.sub(r"\s+", " ", c).strip() for c in cells]
        if rows and not cells[0]:
            rows[-1] = [
                _append(a, b, dehyph) if b else a for a, b in zip(rows[-1], cells, strict=True)
            ]
        else:
            rows.append(cells)
    page = (headers or data)[0].page if (headers or data) else 0
    return Table(title, columns, groups, rows, page)

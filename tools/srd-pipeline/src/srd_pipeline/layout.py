"""PDF → visual lines in reading order, with font style per run.

Notes on the SRD 5.2.1 layout (Adobe InDesign, 594×783 pt pages):
- Two columns: left starts at x≈63, right at x≈313.
- Span bounding boxes of bold/italic runs are offset vertically, so lines are grouped by the
  text *baseline* (span origin), which is exact.
- Running footer: "System Reference Document 5.2.1" and the page number, baseline > 740.
"""

from dataclasses import dataclass, field, replace
from pathlib import Path

import pymupdf

COLUMN_SPLIT = 297.0  # half the page width
FOOTER_BASELINE = 740.0
BASELINE_TOLERANCE = 1.5


@dataclass(frozen=True)
class Span:
    text: str
    font: str
    size: float
    x: float = field(default=0.0, compare=False)  # left edge, used for table columns
    x1: float = field(default=0.0, compare=False)  # right edge (spanning table headers)

    @property
    def bold(self) -> bool:
        return "Bold" in self.font or "SemiBold" in self.font

    @property
    def italic(self) -> bool:
        return "Italic" in self.font

    @property
    def family(self) -> str:
        return self.font.split("-")[0]


@dataclass
class Line:
    page: int  # 1-based, as printed in the SRD
    column: int  # 0 = left, 1 = right
    x: float  # left edge of the first span
    baseline: float
    spans: list[Span] = field(default_factory=list)

    @property
    def text(self) -> str:
        return "".join(s.text for s in self.spans).strip()

    @property
    def first(self) -> Span:
        return self.spans[0]

    def __repr__(self) -> str:
        return (
            f"<p{self.page} c{self.column} x{self.x:.0f} y{self.baseline:.0f} {self.text[:50]!r}>"
        )


def _page_lines(page: pymupdf.Page, page_no: int, two_columns: bool = True) -> list[Line]:
    raw: list[tuple[int, float, float, Span]] = []
    for block in page.get_text("dict", flags=pymupdf.TEXT_PRESERVE_WHITESPACE)["blocks"]:
        for line in block.get("lines", []):
            for s in line["spans"]:
                x, y = s["origin"]
                if y > FOOTER_BASELINE:
                    continue
                column = 1 if two_columns and s["bbox"][0] >= COLUMN_SPLIT else 0
                # Non-breaking and zero-width spaces are typesetting, not content.
                text = s["text"].replace("\u00a0", " ").replace("\u200b", "")
                text = "".join(ch for ch in text if ch >= " " or ch == "\t")  # stray BEL etc.
                span = Span(text, s["font"], round(s["size"], 2), x, s["bbox"][2])
                raw.append((column, y, x, span))

    raw.sort(key=lambda r: (r[0], r[1], r[2]))
    lines: list[Line] = []
    for column, y, x, span in raw:
        current = lines[-1] if lines else None
        if (
            current is not None
            and current.column == column
            and abs(current.baseline - y) <= BASELINE_TOLERANCE
        ):
            current.spans.append(span)
        else:
            lines.append(Line(page_no, column, x, y, [span]))
    # Order runs left to right (baselines can differ by a fraction of a point within a line),
    # then add a space where runs have a visible gap but no space glyph (small-caps titles).
    for line in lines:
        line.spans.sort(key=lambda sp: sp.x)
        for k in range(1, len(line.spans)):
            prev, span = line.spans[k - 1], line.spans[k]
            if (
                span.x - prev.x1 > 1.0
                and not prev.text.endswith((" ", "\t"))
                and not span.text.startswith((" ", "\t"))
            ):
                line.spans[k] = replace(span, text=" " + span.text)
    # Drop whitespace-only spans at line edges, and empty lines.
    out = []
    for line in lines:
        while line.spans and not line.spans[-1].text.strip():
            line.spans.pop()
        while line.spans and not line.spans[0].text.strip():
            line.spans.pop(0)
        if line.spans:
            # Indented lines can start with an invisible whitespace run at the margin; the
            # line's position is where its first visible text starts.
            line.x = line.spans[0].x
            out.append(line)
    return _merge_full_width_tables(_attach_superscripts(out))


SUPERSCRIPT_SIZE = 7.0


def _attach_superscripts(lines: list[Line]) -> list[Line]:
    """Footnote markers ("†") are set small and raised, so they land on a line of their own.
    Merge such a line into the nearest line of normal text in its column."""
    out: list[Line] = []
    # Only marker-sized text: the stat blocks' 6 pt "MOD SAVE" header is a real line.
    tiny = [
        ln for ln in lines if all(s.size < SUPERSCRIPT_SIZE for s in ln.spans) and len(ln.text) <= 2
    ]
    for line in lines:
        if line not in tiny:
            out.append(line)
    for line in tiny:
        candidates = [
            ln for ln in out if ln.column == line.column and abs(ln.baseline - line.baseline) < 10
        ]
        if not candidates:
            out.append(line)  # nothing nearby: keep it rather than lose it
            continue
        target = min(candidates, key=lambda ln: abs(ln.baseline - line.baseline))
        target.spans = sorted(target.spans + line.spans, key=lambda s: s.x)
        target.x = target.spans[0].x
    return out


def is_table_text(line: Line) -> bool:
    """Table header (9.25 pt) or cell (9.5 pt) text; sidebars use 9 pt and small caps."""
    f = line.first
    return f.family == "GillSans" and "-SC" not in f.font and 9.2 <= f.size <= 9.6


def is_table_header(line: Line) -> bool:
    """Header rows are set at exactly 9.25 pt (bold 9.5 pt is a label, e.g. "Casting Time:")."""
    return is_table_text(line) and line.first.bold and abs(line.first.size - 9.25) < 0.05


def is_table_title(line: Line) -> bool:
    f = line.first
    # Small-caps 11 pt titles belong to sidebars, not tables.
    return f.family == "GillSans" and f.bold and "-SC" not in f.font and 10.0 <= f.size <= 11.0


def _header_texts(line: Line) -> list[str]:
    return [s.text.strip() for s in line.spans if s.text.strip()]


def _block_around(lines: list[Line], i: int) -> tuple[int, int]:
    """Indices [start, end) of the run of table-text lines around lines[i] in its column."""
    start = end = i
    while (
        start > 0
        and is_table_text(lines[start - 1])
        and lines[start - 1].column == lines[i].column
        and lines[start].baseline - lines[start - 1].baseline < 20
    ):
        start -= 1
    while (
        end + 1 < len(lines)
        and is_table_text(lines[end + 1])
        and lines[end + 1].column == lines[i].column
        and lines[end + 1].baseline - lines[end].baseline < 20
    ):
        end += 1
    return start, end + 1


def _merge_full_width_tables(lines: list[Line]) -> list[Line]:
    """Class tables run across both columns; their right half would otherwise be read as a
    separate table after the right column's text. Merge both halves into single rows, placed
    where the left half (with the title) is."""
    for i, left in enumerate(lines):
        if left.column != 0 or not (is_table_header(left)):
            continue
        partner = next(
            (
                k
                for k, r in enumerate(lines)
                if r.column == 1
                and is_table_header(r)
                and abs(r.baseline - left.baseline) <= BASELINE_TOLERANCE
                # a right-column table with its own title is a separate table
                and not any(
                    is_table_title(t) and t.column == 1 and 0 < r.baseline - t.baseline < 30
                    for t in lines
                )
            ),
            None,
        )
        if partner is None:
            continue
        if _header_texts(lines[partner]) == _header_texts(left):
            continue  # same columns repeated: the table continues in the next column
        l0, l1 = _block_around(lines, i)
        # Right-half rows can be far apart when left cells wrap over several lines, so take every
        # right-column table line within the left half's vertical extent.
        top, bottom = lines[l0].baseline, lines[l1 - 1].baseline
        right = {
            k
            for k, r in enumerate(lines)
            if r.column == 1
            and is_table_text(r)
            # spanning group headers ("——Spell Slots per Spell Level——") sit a little higher
            and top - (12 if is_table_header(r) else BASELINE_TOLERANCE)
            <= r.baseline
            <= bottom + BASELINE_TOLERANCE
        }
        rows: list[Line] = []
        for line in sorted(
            lines[l0:l1] + [lines[k] for k in sorted(right)], key=lambda ln: (ln.baseline, ln.x)
        ):
            if rows and abs(rows[-1].baseline - line.baseline) <= BASELINE_TOLERANCE:
                rows[-1].spans = sorted(rows[-1].spans + line.spans, key=lambda sp: sp.x)
                rows[-1].x = rows[-1].spans[0].x
            else:
                rows.append(Line(line.page, 0, line.x, line.baseline, list(line.spans)))
        rest = [ln for k, ln in enumerate(lines) if not (l0 <= k < l1 or k in right)]
        insert_at = sum(1 for k in range(l0) if k not in right)
        return _merge_full_width_tables(rest[:insert_at] + rows + rest[insert_at:])
    return lines


# Pages set as one full-width column (the Legal Information page).
SINGLE_COLUMN_PAGES = {1}


def extract_lines(pdf: Path, first_page: int = 1, last_page: int | None = None) -> list[Line]:
    """All visual lines from first_page..last_page (1-based, inclusive) in reading order."""
    doc = pymupdf.open(pdf)
    last = last_page or doc.page_count
    lines: list[Line] = []
    for page_no in range(first_page, last + 1):
        lines.extend(_page_lines(doc[page_no - 1], page_no, page_no not in SINGLE_COLUMN_PAGES))
    return lines


def table_of_contents(pdf: Path) -> list[tuple[int, str, int]]:
    """(level, title, page) entries from the PDF's own bookmarks."""
    return [(lvl, title.strip(), page) for lvl, title, page in pymupdf.open(pdf).get_toc()]

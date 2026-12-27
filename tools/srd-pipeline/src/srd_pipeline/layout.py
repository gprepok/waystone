"""PDF → visual lines in reading order, with font style per run.

Notes on the SRD 5.2.1 layout (Adobe InDesign, 594×783 pt pages):
- Two columns: left starts at x≈63, right at x≈313.
- Span bounding boxes of bold/italic runs are offset vertically, so lines are grouped by the
  text *baseline* (span origin), which is exact.
- Running footer: "System Reference Document 5.2.1" and the page number, baseline > 740.
"""

from dataclasses import dataclass, field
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


def _page_lines(page: pymupdf.Page, page_no: int) -> list[Line]:
    raw: list[tuple[int, float, float, Span]] = []
    for block in page.get_text("dict", flags=pymupdf.TEXT_PRESERVE_WHITESPACE)["blocks"]:
        for line in block.get("lines", []):
            for s in line["spans"]:
                x, y = s["origin"]
                if y > FOOTER_BASELINE:
                    continue
                column = 0 if s["bbox"][0] < COLUMN_SPLIT else 1
                raw.append((column, y, x, Span(s["text"], s["font"], round(s["size"], 2), x)))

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
    return out


def extract_lines(pdf: Path, first_page: int = 1, last_page: int | None = None) -> list[Line]:
    """All visual lines from first_page..last_page (1-based, inclusive) in reading order."""
    doc = pymupdf.open(pdf)
    last = last_page or doc.page_count
    lines: list[Line] = []
    for page_no in range(first_page, last + 1):
        lines.extend(_page_lines(doc[page_no - 1], page_no))
    return lines


def table_of_contents(pdf: Path) -> list[tuple[int, str, int]]:
    """(level, title, page) entries from the PDF's own bookmarks."""
    return [(lvl, title.strip(), page) for lvl, title, page in pymupdf.open(pdf).get_toc()]

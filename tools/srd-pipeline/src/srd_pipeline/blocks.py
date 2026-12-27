"""Body text → Markdown blocks (paragraphs and tables), shared by all content parsers."""

from dataclasses import dataclass, field

from .layout import Line
from .text import Dehyphenator, join_lines, runs_to_markdown, table_to_markdown

COLUMN_LEFT = (63.0, 313.5)
INDENT = 4.0


def is_indented(line: Line) -> bool:
    return line.x - COLUMN_LEFT[line.column] > INDENT


def is_body(line: Line) -> bool:
    return line.first.family == "Cambria"


def is_table_title(line: Line) -> bool:
    return line.first.family == "GillSans" and line.first.bold and 10.0 <= line.first.size <= 11.0


def is_table_text(line: Line) -> bool:
    return line.first.family == "GillSans" and 9.0 <= line.first.size <= 9.6


@dataclass
class Blocks:
    """Markdown blocks plus anything the parser couldn't place, for the review report."""

    blocks: list[str] = field(default_factory=list)
    skipped: list[Line] = field(default_factory=list)
    raw_blocks: int = 0  # runs of unrecognised lines kept line-by-line (e.g. embedded stat blocks)


def _label(line: Line) -> str | None:
    """'bold' or 'bold-italic' if the line opens with a run-in label ("**Object Creation.**",
    "***Cantrip Upgrade.***"). A bold run that doesn't end in a full stop is just bold text
    (e.g. a stat block name wrapping across lines)."""
    first = line.first
    if not first.bold or not first.text.rstrip().endswith((".", ":")):
        return None
    return "bold-italic" if first.italic else "bold"


def _ends_sentence(line: Line) -> bool:
    return line.text.rstrip().endswith((".", ":", "!", "?", "”", ")"))


def _hanging(first: Line) -> bool:
    """Labelled list items ("**Object Creation.** You create…", "• …") start at the margin and
    indent their continuation lines: the opposite of normal first-line-indented paragraphs."""
    return not is_indented(first) and (first.text.startswith("•") or _label(first) == "bold")


def starts_paragraph(para: list[Line], line: Line) -> bool:
    if line.text.startswith("•"):
        return True
    if _label(line) and _ends_sentence(para[-1]):
        return True  # run-in labels start a paragraph when the previous one has ended
    if line.page != para[-1].page or line.column != para[-1].column:
        # Continuing into the next column or page: only a first-line indent starts a new one.
        return is_indented(line) and not _hanging(para[0])
    if _hanging(para[0]):
        if len(para) >= 2 and is_indented(para[-1]) and abs(line.x - para[-1].x) > 2:
            return True  # a different indent than this item's continuation lines: new paragraph
        return not is_indented(line)
    return is_indented(line)


def to_blocks(lines: list[Line], dehyph: Dehyphenator) -> Blocks:
    out = Blocks()
    para: list[Line] = []

    def flush() -> None:
        if para:
            text = join_lines(para, dehyph)
            if text.startswith("•"):
                text = "- " + text[1:].lstrip()  # a real Markdown list item
            out.blocks.append(text)
            para.clear()

    i = 0
    while i < len(lines):
        line = lines[i]
        if is_body(line):
            if para and starts_paragraph(para, line):
                flush()
            para.append(line)
            i += 1
            continue
        if is_table_title(line) or is_table_text(line):
            flush()
            title = line.text if is_table_title(line) else None
            j = i + 1 if title else i
            rows: list[Line] = []
            while j < len(lines) and is_table_text(lines[j]):
                rows.append(lines[j])
                j += 1
            if rows:
                out.blocks.append(table_block(title, rows))
            elif title:
                out.skipped.append(line)
            i = j
            continue
        # Anything else (an embedded stat block): keep every line so no content is lost.
        flush()
        j = i
        while j < len(lines) and not is_body(lines[j]) and not is_table_title(lines[j]):
            j += 1
        if j == i:
            j = i + 1
        # Markdown hard line breaks ("  \n") keep the stat block's line structure.
        out.blocks.append("  \n".join(runs_to_markdown(ln.spans).strip() for ln in lines[i:j]))
        out.raw_blocks += 1
        i = j
    flush()
    return out


def table_block(title: str | None, rows: list[Line]) -> str:
    header_line = rows[0]
    columns = [s.x for s in header_line.spans if s.text.strip()]
    header = [s.text.strip() for s in header_line.spans if s.text.strip()]

    def cells(line: Line) -> list[str]:
        out = [""] * len(columns)
        for s in line.spans:
            if not s.text.strip():
                continue
            idx = max((k for k, cx in enumerate(columns) if s.x >= cx - 3), default=0)
            out[idx] = (out[idx] + " " + s.text.strip()).strip() if out[idx] else s.text.strip()
        return out

    body: list[list[str]] = []
    for line in rows[1:]:
        row = cells(line)
        if body and not row[0]:  # wrapped cell text continues the previous row
            body[-1] = [(a + " " + b).strip() for a, b in zip(body[-1], row, strict=True)]
        else:
            body.append(row)
    return table_to_markdown(title, header, body)

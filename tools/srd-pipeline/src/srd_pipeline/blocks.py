"""Body text → Markdown blocks (paragraphs, lists, tables, sidebars), shared by all parsers."""

import re
from dataclasses import dataclass, field

from .layout import Line, is_table_text, is_table_title
from .tables import read_table
from .text import Dehyphenator, join_lines, runs_to_markdown

COLUMN_LEFT = (63.0, 313.5)
INDENT = 4.0


def is_indented(line: Line) -> bool:
    return line.x - COLUMN_LEFT[line.column] > INDENT


def _indent(line: Line) -> float:
    """Indent relative to the line's own column margin."""
    return line.x - COLUMN_LEFT[line.column]


def is_body(line: Line) -> bool:
    # Optima: stat block text; GillSans-Light: the bullet list in "Difficult Terrain".
    return line.first.family in ("Cambria", "Optima") or line.first.font == "GillSans-Light"


def is_table_note(line: Line) -> bool:
    """Footnotes under tables ("*Halve the value…") are set in 8 pt GillSans (judged by the
    line's main text: it may start with a tiny "†" marker)."""
    f = max(line.spans, key=lambda s: len(s.text.strip()))
    return f.family == "GillSans" and "-SC" not in f.font and 7.5 <= f.size <= 8.5


def is_sidebar_title(line: Line) -> bool:
    return "-SC" in line.first.font


def is_sidebar_text(line: Line) -> bool:
    f = line.first
    # ScalaSans: a labelled list inside one sidebar ("Running a Monster").
    return (f.family == "GillSans" and "-SC" not in f.font and 8.5 <= f.size < 9.2) or (
        f.family == "ScalaSansOffc"
    )


def is_formula_or_grid(line: Line) -> bool:
    """10 pt GillSans: formula boxes ("Passive Perception = 10 + …") and term grids
    (the senses, the hazards…)."""
    f = line.first
    return (
        f.family == "GillSans"
        and "-SC" not in f.font
        and "Light" not in f.font
        and abs(f.size - 10) < 0.2
    )


def formula_or_grid(lines: list[Line], dehyph: Dehyphenator) -> str:
    """Formulas (first run bold) become one paragraph each; grids become a list, read down
    each column (terms are alphabetical that way)."""
    if lines[0].first.bold:
        formulas: list[list[Line]] = []
        for ln in lines:
            if ln.first.bold or not formulas:
                formulas.append([ln])
            else:
                formulas[-1].append(ln)
        return "\n\n".join(join_lines(f, dehyph) for f in formulas)
    cells = sorted(
        (round(s.x), ln.baseline, s.text.strip())
        for ln in lines
        for s in ln.spans
        if s.text.strip()
    )
    return "\n".join(f"- {text}" for _, _, text in cells)


@dataclass
class Blocks:
    """Markdown blocks plus anything the parser couldn't place, for the review report."""

    blocks: list[str] = field(default_factory=list)
    skipped: list[Line] = field(default_factory=list)
    raw_blocks: int = 0  # runs of unrecognised lines kept line-by-line (e.g. embedded stat blocks)


def read_properties(
    lines: list[Line], labels: dict[str, str]
) -> tuple[dict[str, str], list[Line], list[str]]:
    """Consume leading "Label: value" lines (bold label, wrapped values hanging-indented).

    Returns (values by canonical name, remaining lines, labels as printed).
    """
    props: dict[str, str] = {}
    seen: list[str] = []
    current: str | None = None
    family = ""
    i = 0
    while i < len(lines):
        line = lines[i]
        first = line.first
        label = next((lab for lab in labels if line.text.startswith(lab)), None)
        if label and first.bold:
            current, family = labels[label], first.family
            props[current] = line.text[len(label) :].strip()
            seen.append(label)
        elif current and not first.bold and first.family == family and is_indented(line):
            props[current] = f"{props[current]} {line.text}".strip()
        else:
            break
        i += 1
    return props, lines[i:], seen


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
    if _label(line) and (_ends_sentence(para[-1]) or para[0].text.startswith("•")):
        return True  # run-in labels start a paragraph when the previous one has ended
    if line.page != para[-1].page or line.column != para[-1].column:
        # Continuing into the next column or page: only a first-line indent starts a new one.
        return is_indented(line) and not _hanging(para[0])
    if _hanging(para[0]):
        if len(para) >= 2 and is_indented(para[-1]) and abs(_indent(line) - _indent(para[-1])) > 2:
            return True  # a different indent than this item's continuation lines: new paragraph
        return not is_indented(line)
    # An indented line continuing an unfinished sentence is a typesetting slip, not a new paragraph.
    return is_indented(line) and _ends_sentence(para[-1])


def to_blocks(lines: list[Line], dehyph: Dehyphenator) -> Blocks:
    out = Blocks()
    para: list[Line] = []
    floats: list[str] = []  # sidebars/tables placed mid-sentence; emitted after the paragraph

    def flush() -> None:
        if para:
            text = join_lines(para, dehyph)
            if text.startswith("•"):
                text = "- " + text[1:].lstrip()  # a real Markdown list item
            out.blocks.append(text)
            para.clear()
        out.blocks.extend(floats)
        floats.clear()

    def place(block: str) -> None:
        """A box that interrupts an unfinished sentence floats on the page: the sentence
        continues after it, so the box goes after the paragraph."""
        if para and not _ends_sentence(para[-1]):
            floats.append(block)
        else:
            flush()
            out.blocks.append(block)

    i = 0
    while i < len(lines):
        line = lines[i]
        if is_body(line):
            if para and starts_paragraph(para, line):
                flush()
            para.append(line)
            i += 1
            continue
        table_follows = i + 1 < len(lines) and is_table_text(lines[i + 1])
        if is_formula_or_grid(line) and not (is_table_title(line) and table_follows):
            # 10 pt GillSans formulas share the table-title style; only a following table row
            # makes the line a table title.
            j = i
            while j < len(lines) and is_formula_or_grid(lines[j]):
                j += 1
            place(formula_or_grid(lines[i:j], dehyph))
            i = j
            continue
        if is_table_title(line) or is_table_text(line):
            start = i + 1 if is_table_title(line) else i
            title_text = line.text
            # A wrapped title ("Multiclass Spellcaster:" / "Spell Slots per Spell Level").
            while start > i and start < len(lines) and is_table_title(lines[start]):
                title_text = f"{title_text} {lines[start].text}"
                start += 1
            j = start
            while j < len(lines) and is_table_text(lines[j]):
                j += 1
            if j > start:
                title = title_text if start > i else None
                place(read_table(title, lines[start:j], dehyph).markdown())
            else:
                # A table title without a table: keep the text, and report it.
                out.blocks.append(f"**{line.text}**")
                out.skipped.append(line)
            i = max(j, i + 1)
            continue
        if is_table_note(line):
            j = i
            while j < len(lines) and is_table_note(lines[j]):
                j += 1
            note = join_lines(lines[i:j], dehyph)
            # The footnote marker is a literal asterisk, not Markdown emphasis.
            place(re.sub(r"^\*", lambda _: "\\*", note))
            i = j
            continue
        if is_sidebar_title(line):
            # Sidebar: small-caps title + 9 pt text, rendered as a quoted note.
            j = i + 1
            while j < len(lines) and is_sidebar_text(lines[j]):
                j += 1
            # Paragraphs inside the box start with a first-line indent; labelled list items
            # ("**Special Abilities.** …") start at the margin and indent their continuation.
            box = lines[i + 1 : j]
            margin = min((ln.x for ln in box), default=0.0)
            paras: list[list[Line]] = []
            for ln in box:
                hanging = bool(paras) and paras[-1][0].x - margin <= INDENT and _label(paras[-1][0])
                new = (
                    not paras
                    or (_label(ln) and ln.x - margin <= INDENT and _ends_sentence(paras[-1][-1]))
                    or (ln.x - margin > INDENT and not hanging)
                )
                if new:
                    paras.append([ln])
                else:
                    paras[-1].append(ln)
            body = "\n>\n".join(f"> {join_lines(p, dehyph)}" for p in paras)
            place(f"> **{line.text}**\n>\n{body}")
            i = j
            continue
        flush()
        # Anything else (an embedded stat block): keep every line so no content is lost.
        j = i
        while j < len(lines) and not is_body(lines[j]) and not is_table_title(lines[j]):
            j += 1
        j = max(j, i + 1)
        # Markdown hard line breaks ("  \n") keep the stat block's line structure.
        out.blocks.append("  \n".join(runs_to_markdown(ln.spans).strip() for ln in lines[i:j]))
        out.raw_blocks += 1
        i = j
    flush()
    return out

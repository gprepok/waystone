"""Lines → Markdown text: paragraphs, inline styles, tables, and line-end dehyphenation."""

import re
from collections.abc import Iterable
from dataclasses import dataclass, field, replace

from .layout import Line, Span

# Hyphenated words that occur *within* a line somewhere in the document ("30-foot", "Half-Orc").
# Line-end hyphens are kept only when the joined word is attested this way.
SOFT_HYPHEN = "\u00ad"  # discretionary hyphen: always a line-break artefact

_HYPHENATED = re.compile(r"[A-Za-z0-9’']+(?:-[A-Za-z0-9’']+)+")


@dataclass
class Dehyphenator:
    # Reviewed decisions for line-end hyphens attested in neither form ("keep" or "join").
    overrides: dict[str, str] = field(default_factory=dict)
    hyphenated: set[str] = field(default_factory=set)
    solid: set[str] = field(default_factory=set)
    unresolved: set[str] = field(
        default_factory=set
    )  # neither form seen: joined, logged for review

    @classmethod
    def from_lines(
        cls, lines: Iterable[Line], overrides: dict[str, str] | None = None
    ) -> "Dehyphenator":
        d = cls(overrides={k.lower(): v for k, v in (overrides or {}).items()})
        for line in lines:
            text = line.text
            body = text[:-1] if text.endswith("-") else text  # ignore the line-end hyphen itself
            d.hyphenated.update(w.lower() for w in _HYPHENATED.findall(body))
            d.solid.update(w.lower() for w in re.findall(r"[A-Za-z’']+", body))
        return d

    def keep_hyphen(self, left: str, right: str) -> bool:
        """`left` ends a line with "-", `right` starts the next: is the hyphen part of the word?"""
        m_left = re.search(r"([A-Za-z0-9’']+)-$", left)
        m_right = re.match(r"([A-Za-z0-9’']+)", right)
        if not m_left or not m_right:
            return True
        a, b = m_left.group(1), m_right.group(1)
        decision = self.overrides.get(f"{a}-{b}".lower())
        if decision is not None:
            return decision == "keep"
        if a[-1].isdigit():
            return True  # "100-foot", "2-pound"
        if not b[0].islower() or (a + "-" + b).lower() in self.hyphenated:
            return True  # real hyphen: "Half-Orc", "30-foot", "non-magical"
        if (a + b).lower() not in self.solid:
            self.unresolved.add(f"{a}-{b}")  # neither form attested: join, but report it
        return False


def _style(span: Span) -> str:
    if span.bold and span.italic:
        return "***"
    if span.italic:
        return "*"
    if span.bold:
        return "**"
    return ""


def runs_to_markdown(spans: list[Span]) -> str:
    """Merge adjacent spans of the same style and wrap them in Markdown emphasis."""
    out: list[str] = []
    current_style, buf = None, ""
    for span in spans:
        style = _style(span)
        if style == current_style:
            buf += span.text
            continue
        if current_style is not None:
            out.append(_wrap(buf, current_style))
        current_style, buf = style, span.text
    if current_style is not None:
        out.append(_wrap(buf, current_style))
    return "".join(out)


def _wrap(text: str, marker: str) -> str:
    if not marker or not text.strip():
        return text
    lead = text[: len(text) - len(text.lstrip())]
    trail = text[len(text.rstrip()) :]
    return f"{lead}{marker}{text.strip()}{marker}{trail}"


def join_lines(lines: list[Line], dehyph: Dehyphenator) -> str:
    """Concatenate wrapped lines into one Markdown string.

    Joining happens on styled runs, before Markdown conversion, so a hyphenated italic word
    ("*Thunder-*" / "*wave*") rejoins correctly and emphasis split across lines merges.
    """
    spans: list[Span] = []
    for line in lines:
        incoming = list(line.spans)
        if spans and incoming:
            prev, nxt = spans[-1], incoming[0]
            left, right = prev.text.rstrip(), nxt.text.lstrip()
            if left.endswith(SOFT_HYPHEN):  # soft hyphen: always a typesetting break
                left = left[:-1]
            elif left.endswith("-") and not left.endswith(" -"):
                if not dehyph.keep_hyphen(left, right):
                    left = left[:-1]
            elif not (left.endswith(("—", "/")) or right.startswith("—")):  # em dash, wrapped URL
                left += " "  # em dashes are set without spaces
            spans[-1] = replace(prev, text=left)
            incoming[0] = replace(nxt, text=right)
        spans.extend(incoming)
    text = runs_to_markdown(spans).replace(SOFT_HYPHEN, "")
    return re.sub(r"[ \t]+", " ", text).strip()


def table_to_markdown(title: str | None, header: list[str], rows: list[list[str]]) -> str:
    def row(cells: list[str]) -> str:
        return "| " + " | ".join(c.replace("|", "\\|") for c in cells) + " |"

    parts = []
    if title:
        parts.append(f"**{title}**\n")
    parts.append(row(header))
    parts.append(row(["---"] * len(header)))
    parts.extend(row(r) for r in rows)
    return "\n".join(parts)

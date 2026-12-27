"""The Rules Glossary: conventions, abbreviations and rule definitions (conditions included).

Entries are 12 pt headings with an optional tag in brackets ("Attack [Action]", "Blinded
[Condition]"). Some entries list their family as a grid of terms (the six areas of effect, the
fifteen conditions, the fourteen creature types), which are checked against the tagged entries.
"""

import re
from dataclasses import dataclass, field
from typing import Any

from .blocks import to_blocks
from .layout import Line
from .outline import Node
from .spells import slug
from .text import Dehyphenator

HEADING_RE = re.compile(r"^(.+?)(?: \[(.+)\])?$")
QUOTED_RE = re.compile(r"“([^”]+?)[.,]?”")


@dataclass
class Parsed:
    rules: list[dict[str, Any]] = field(default_factory=list)
    abbreviations: list[dict[str, str]] = field(default_factory=list)
    tags: list[str] = field(default_factory=list)
    grids: dict[str, list[str]] = field(default_factory=dict)  # entry name → listed terms
    problems: list[str] = field(default_factory=list)


def _is_grid(line: Line) -> bool:
    f = line.first
    return f.family == "GillSans" and f.font == "GillSans" and abs(f.size - 10) < 0.2


def _grid_terms(lines: list[Line]) -> list[str]:
    """Terms set in columns, read down each column (they're alphabetical that way)."""
    spans = [s for ln in lines for s in ln.spans if s.text.strip()]
    order = {id(s): (round(s.x), ln.baseline) for ln in lines for s in ln.spans}
    return [s.text.strip() for s in sorted(spans, key=lambda s: order[id(s)])]


def parse_abbreviations(lines: list[Line]) -> list[dict[str, str]]:
    """Two staggered columns of "AC  Armor Class" (bold abbreviation, then its meaning); a
    regular-weight run below continues the meaning ("Material" / "component")."""
    spans = [
        (ln.baseline, s)
        for ln in lines
        if ln.first.family == "GillSans" and abs(ln.first.size - 10) < 0.2
        for s in ln.spans
        if s.text.strip()
    ]
    out: list[dict[str, str]] = []
    left_edge = min((s.x for _, s in spans), default=0)
    for in_left in (True, False):
        current: dict[str, str] | None = None
        column = [(y, s) for y, s in spans if (s.x < left_edge + 110) == in_left]
        for _, s in sorted(column, key=lambda c: (c[0], c[1].x)):
            text = s.text.strip()
            if s.bold:
                current = {"abbreviation": text, "meaning": ""}
                out.append(current)
            elif current is not None:
                current["meaning"] = f"{current['meaning']} {text}".strip()
    return sorted(out, key=lambda a: a["abbreviation"].lower())


def parse_glossary(chapter: Node, dehyph: Dehyphenator, pack: str) -> Parsed:
    out = Parsed()
    conventions = chapter.child("Glossary Conventions")
    text = " ".join(ln.text for ln in conventions.body)
    if m := re.search(r"A tag—(.+?)—indicates", text):
        out.tags = [
            t.strip() for t in re.split(r",\s*(?:or\s+)?|\s+or\s+", m.group(1)) if t.strip()
        ]
    else:
        out.problems.append("Glossary tag list not found in the conventions")
    out.abbreviations = parse_abbreviations(conventions.body)

    definitions = next(c for c in chapter.children if c.title != "Glossary Conventions")
    for node in definitions.children:
        m = HEADING_RE.match(node.title)
        assert m
        name, tag_text = m.group(1), m.group(2)
        tags = [t.strip() for t in tag_text.split(",")] if tag_text else []
        # Split off term grids before paragraph assembly.
        body: list[Line] = []
        grid: list[Line] = []
        for ln in node.body:
            if _is_grid(ln) and not ln.text.startswith("•"):
                grid.append(ln)
            else:
                body.append(ln)
        blocks = to_blocks(body, dehyph)
        if blocks.raw_blocks:
            out.problems.append(f"Rule {node.title} (p{node.page}): unrecognised lines")
        description = "\n\n".join(blocks.blocks)
        rule: dict[str, Any] = {
            "kind": "dnd5e.rule",
            "schemaVersion": 1,
            "key": f"{pack}:rule:{slug(name)}",
            "name": name,
            **({"tags": tags} if tags else {}),
            "description": description,
        }
        if grid:
            terms = _grid_terms(grid)
            out.grids[name] = terms
            rule["lists"] = terms
        see_also = re.findall(r"\*See also\*(.+?)(?:\n\n|$)", description, re.S)
        refs = [r for part in see_also for r in QUOTED_RE.findall(part)]
        if refs:
            rule["seeAlso"] = refs
        rule["source"] = {"pack": pack, "page": node.page}
        out.rules.append(rule)
    return out


def check_glossary(parsed: Parsed, document_titles: set[str], monster_types: set[str]) -> list[str]:
    problems = []
    names = {r["name"] for r in parsed.rules}
    # References may use an abbreviation ("NPC" → "Nonplayer character" → Nonplayer Character).
    by_lower = {n.lower(): n for n in names}
    expanded = {a["abbreviation"]: by_lower.get(a["meaning"].lower()) for a in parsed.abbreviations}
    for tag in parsed.tags:
        if tag not in names:
            problems.append(f"Glossary tag {tag!r} has no entry of its own")
    for rule in parsed.rules:
        for tag in rule.get("tags", []):
            if tag not in parsed.tags:
                problems.append(f"{rule['name']}: tag {tag!r} is not one of the glossary's tags")
        for ref in rule.get("seeAlso", []):
            if ref not in names and ref not in document_titles and not expanded.get(ref):
                problems.append(f"{rule['name']}: “See also” target {ref!r} not found")
    # Term grids list exactly the entries of their family.
    for family, terms in parsed.grids.items():
        tagged = {r["name"] for r in parsed.rules if family in r.get("tags", [])}
        if family == "Creature Type":
            if set(terms) != monster_types:
                problems.append(
                    f"Creature types listed {sorted(terms)} ≠ "
                    f"types used by monsters {sorted(monster_types)}"
                )
        elif set(terms) != tagged:
            problems.append(
                f"{family}: listed {sorted(terms)} ≠ entries tagged [{family}] {sorted(tagged)}"
            )
    return problems

"""The Gameplay Toolbox: reference sections, traps, poisons and DM tables.

- Each top-level section (Travel Pace, Curses and Magical Contagions, Environmental Effects…)
  becomes a `dnd5e.reference` entry: Markdown with its sub-headings, tables included.
- Example traps become `dnd5e.trap`, sample poisons become `dnd5e.item` (category "poison").
- Tables a DM tool needs (XP Budget per Character, Travel Terrain…) become `dnd5e.table`.
"""

import re
from dataclasses import dataclass, field
from typing import Any

from .blocks import read_properties, to_blocks
from .equipment import parse_cost
from .layout import is_table_text, is_table_title
from .origins import labelled
from .outline import Node
from .spells import slug
from .tables import read_table
from .text import Dehyphenator

TABLES = (
    "Travel Terrain",
    "Sample Fear DCs",
    "Sample Mental Stress Effects",
    "XP Budget per Character",
)
TRAP_LABELS = {"Trigger:": "trigger", "Duration:": "duration"}


@dataclass
class Parsed:
    references: list[dict[str, Any]] = field(default_factory=list)
    traps: list[dict[str, Any]] = field(default_factory=list)
    poisons: list[dict[str, Any]] = field(default_factory=list)
    tables: list[dict[str, Any]] = field(default_factory=list)
    problems: list[str] = field(default_factory=list)


def _md(node: Node, dehyph: Dehyphenator) -> str:
    return "\n\n".join(to_blocks(node.body, dehyph).blocks)


def section_markdown(
    node: Node, dehyph: Dehyphenator, depth: int = 2, skip: set[str] = frozenset()
) -> str:
    """A section and its sub-sections as Markdown, sub-headings as ##/### (entries in `skip` are
    left out because they are extracted as their own content)."""
    parts = [_md(node, dehyph)] if node.body else []
    for child in node.children:
        if child.title in skip:
            continue
        parts.append(f"{'#' * min(depth, 6)} {child.title}")
        parts.append(section_markdown(child, dehyph, depth + 1, skip))
    return "\n\n".join(p for p in parts if p)


def find_table(node: Node, title: str, dehyph: Dehyphenator):
    """Like classes.take_table, but leaves the table in the text (reference sections keep it)."""
    for n in node.walk():
        for i, line in enumerate(n.body):
            if is_table_title(line) and line.text == title:
                j = i + 1
                while j < len(n.body) and is_table_text(n.body[j]):
                    j += 1
                return read_table(title, n.body[i + 1 : j], dehyph)
    return None


def _number(cell: str) -> int | None:
    return int(cell.replace(",", "")) if re.fullmatch(r"[\d,]+", cell) else None


def parse_traps(section: Node, dehyph: Dehyphenator, pack: str, out: Parsed) -> None:
    parts_text = _md(section.child("Parts of a Trap"), dehyph)  # dehyphenated ("nui-" / "sance")
    # "A trap is designated as a nuisance or as deadly…"
    severities = {
        s.capitalize() for s in re.findall(r"\bas (?:an? )?(nuisance|deadly)\b", parts_text)
    }
    for node in section.child("Example Traps").children:
        n = 0
        while (
            n < len(node.body)
            and node.body[n].first.italic
            and node.body[n].first.family == "Cambria"
        ):
            n += 1
        meta = " ".join(ln.text for ln in node.body[:n])
        # "Deadly Trap (Levels 1–4)" or "Deadly Trap (Levels 11–16) or Nuisance Trap (Levels 5–10)"
        found = re.findall(r"(Nuisance|Deadly) Trap \(Levels (\d+)–(\d+)\)", meta)
        if not found:
            out.problems.append(f"Trap {node.title} (p{node.page}): severity line {meta!r}")
            continue
        for severity, _, _ in found:
            if severity not in severities:
                out.problems.append(
                    f"Trap {node.title}: severity {severity!r} isn't described in Parts of a Trap"
                )
        props, rest, _ = read_properties(node.body[n:], TRAP_LABELS)
        intro, labelled_parts = labelled(to_blocks(rest, dehyph).blocks)
        parts = {p["name"]: p["description"] for p in labelled_parts}
        trap: dict[str, Any] = {
            "kind": "dnd5e.trap",
            "schemaVersion": 1,
            "key": f"{pack}:trap:{slug(node.title)}",
            "name": node.title,
            "severityText": meta,
            "severities": [
                {"severity": sev, "levels": {"min": int(lo), "max": int(hi)}}
                for sev, lo, hi in found
            ],
            "trigger": props.get("trigger", ""),
            "duration": props.get("duration", ""),
            "description": "\n\n".join(intro),
        }
        for label, key in (
            ("Detect and Disarm", "detectAndDisarm"),
            ("At Higher Levels", "atHigherLevels"),
        ):
            if label in parts:
                trap[key] = parts.pop(label)
        if parts:  # trap-specific parts: "Escape", "Avoid", "Set the Trap"…
            trap["otherParts"] = [{"name": k, "description": v} for k, v in parts.items()]
        for required in ("trigger", "duration", "detectAndDisarm"):
            if not trap.get(required):
                out.problems.append(f"Trap {node.title}: missing {required}")
        trap["source"] = {"pack": pack, "page": node.page}
        out.traps.append(trap)


def parse_poisons(section: Node, dehyph: Dehyphenator, pack: str, out: Parsed) -> None:
    types = set(re.findall(r"\*\*(\w+)\.\*\*", _md(section, dehyph)))
    for node in section.child("Sample Poisons").children:
        m = re.match(r"^(.+) \(([\d,]+ GP)\)$", node.title)
        kind_line = node.body[0].text if node.body and node.body[0].first.italic else ""
        t = re.match(r"^(\w+) Poison$", kind_line)
        if not m or not t:
            out.problems.append(
                f"Poison {node.title} (p{node.page}): heading or type line not recognised"
            )
            continue
        if t.group(1) not in types:
            out.problems.append(
                f"Poison {m.group(1)}: type {t.group(1)!r} is not one of {sorted(types)}"
            )
        out.poisons.append(
            {
                "kind": "dnd5e.item",
                "schemaVersion": 1,
                "key": f"{pack}:item:{slug(m.group(1))}",
                "name": m.group(1),
                "category": "poison",
                "cost": parse_cost(m.group(2)),
                "poison": {"type": t.group(1)},
                "description": "\n\n".join(to_blocks(node.body[1:], dehyph).blocks),
                "source": {"pack": pack, "page": node.page},
            }
        )


def check_xp_budget(table: dict[str, Any]) -> list[str]:
    """20 levels; budgets rise with level and with difficulty."""
    problems = []
    rows = [[_number(c) for c in r] for r in table["rows"]]
    if [r[0] for r in rows] != list(range(1, 21)):
        problems.append("XP Budget per Character: levels aren't 1–20")
    for r in rows:
        if any(v is None for v in r) or not r[1] < r[2] < r[3]:
            problems.append(
                f"XP Budget per Character: level {r[0]} budgets not increasing: {r[1:]}"
            )
    for k in (1, 2, 3):
        column = [r[k] for r in rows]
        if any(a is None or b is None or a >= b for a, b in zip(column, column[1:], strict=False)):
            problems.append(
                f"XP Budget per Character: column {table['columns'][k]['name']} not increasing"
            )
    return problems


def parse_toolbox(chapter: Node, dehyph: Dehyphenator, pack: str) -> Parsed:
    out = Parsed()
    for title in TABLES:
        table = find_table(chapter, title, dehyph)
        if table is None:
            out.problems.append(f"Table {title!r} not found")
            continue
        out.tables.append(
            {
                "kind": "dnd5e.table",
                "schemaVersion": 1,
                "key": f"{pack}:table:{slug(title)}",
                "name": title,
                "columns": [
                    {"name": c, **({"group": g} if g else {})}
                    for c, g in zip(table.columns, table.groups, strict=True)
                ],
                "rows": table.rows,
                "source": {"pack": pack, "page": table.page},
            }
        )
    xp = next((t for t in out.tables if t["name"] == "XP Budget per Character"), None)
    if xp:
        out.problems += check_xp_budget(xp)

    parse_traps(chapter.child("Traps"), dehyph, pack, out)
    parse_poisons(chapter.child("Poison"), dehyph, pack, out)
    for node in chapter.children:
        skip = {"Example Traps", "Sample Poisons"}
        out.references.append(
            {
                "kind": "dnd5e.reference",
                "schemaVersion": 1,
                "key": f"{pack}:reference:{slug(node.title)}",
                "name": node.title,
                "chapter": chapter.title,
                "description": section_markdown(node, dehyph, 2, skip),
                "source": {"pack": pack, "page": node.page},
            }
        )
    return out

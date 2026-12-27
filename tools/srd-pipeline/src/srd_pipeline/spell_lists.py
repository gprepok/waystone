"""Read the class spell lists ("Bard Spell List" etc.) to cross-check the spell descriptions.

Each list is a series of tables titled "Cantrips (Level 0 Bard Spells)" or "Level 3 Bard Spells",
with columns Spell / School / Special (C = Concentration, R = Ritual, M = specific Material).
"""

import re
from dataclasses import dataclass

from .layout import Line

TITLE_RE = re.compile(r"^(?:Cantrips \(Level 0 (\w+) Spells\)|Level (\d) (\w+) Spells)$")


@dataclass(frozen=True)
class ListedSpell:
    cls: str
    level: int
    name: str
    school: str
    concentration: bool
    ritual: bool
    material: bool
    page: int


def _is_title(line: Line) -> re.Match[str] | None:
    f = line.first
    if f.family == "GillSans" and f.bold and 10.0 <= f.size <= 11.0:
        return TITLE_RE.match(line.text)
    return None


def _is_header(line: Line) -> bool:
    return line.first.bold and [s.text.strip() for s in line.spans if s.text.strip()] == [
        "Spell",
        "School",
        "Special",
    ]


def parse_spell_list(lines: list[Line]) -> list[ListedSpell]:
    out: list[ListedSpell] = []
    level: int | None = None
    cls = ""
    columns: list[float] = []
    for line in lines:
        if m := _is_title(line):
            cls, level = (m.group(1), 0) if m.group(1) else (m.group(3), int(m.group(2)))
            continue
        if _is_header(line):
            columns = [s.x for s in line.spans if s.text.strip()]
            continue
        if level is None or not columns or line.first.family != "GillSans" or line.first.bold:
            continue
        cells = ["", "", ""]
        for s in line.spans:
            if s.text.strip():
                idx = max((k for k, cx in enumerate(columns) if s.x >= cx - 12), default=0)
                cells[idx] = (cells[idx] + " " + s.text.strip()).strip()
        name, school, special = cells
        if not name or not school:
            continue
        flags = {f.strip() for f in special.split(",")}
        out.append(
            ListedSpell(
                cls, level, name, school, "C" in flags, "R" in flags, "M" in flags, line.page
            )
        )
    return out

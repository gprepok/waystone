"""Parse the "Spell Descriptions" chapter into structured spells.

Each spell in SRD 5.2.1 is laid out as:
    <name>                                   GillSans-SemiBold 12
    Level 2 Divination (Cleric, Druid, ...)  Cambria-Italic   (or "Evocation Cantrip (...)")
    Casting Time: / Range: / Components: / Duration:   GillSans-SemiBold 9.5 labels
    description paragraphs (Cambria), tables (GillSans), and optionally
    "Using a Higher-Level Spell Slot." / "Cantrip Upgrade." paragraphs.
"""

import re
from dataclasses import dataclass, field
from typing import Any

from .blocks import read_properties, to_blocks
from .layout import Line
from .text import Dehyphenator

LEVEL_RE = re.compile(r"^Level (\d) (\w+) \((.+)\)$")
CANTRIP_RE = re.compile(r"^(\w+) Cantrip \((.+)\)$")
PROPERTY_LABELS = {
    "Casting Time:": "Casting Time",
    "Range:": "Range",
    "Components:": "Components",
    "Component:": "Components",  # typo in the SRD 5.2.1 PDF (Barkskin); reported as an erratum
    "Duration:": "Duration",
}
HIGHER_LEVEL_LABELS = {
    "***Using a Higher-Level Spell Slot.***": "higherLevels",
    "***Cantrip Upgrade.***": "cantripUpgrade",
}
SCHOOLS = {
    "Abjuration", "Conjuration", "Divination", "Enchantment",
    "Evocation", "Illusion", "Necromancy", "Transmutation",
}  # fmt: skip


@dataclass
class ParseResult:
    spells: list[dict[str, Any]] = field(default_factory=list)
    problems: list[str] = field(default_factory=list)  # must be fixed before release
    notes: list[str] = field(default_factory=list)  # known limitations, for the review report
    # typos in the source PDF that were worked around
    errata: list[str] = field(default_factory=list)
    # spell key → (title, page, lines) of a summoned creature's stat block, for the monster parser
    stat_blocks: dict[str, tuple[str, int, list[Line]]] = field(default_factory=dict)


def slug(name: str) -> str:
    s = name.lower().replace("’", "").replace("'", "")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def _is_heading(line: Line) -> bool:
    f = line.first
    return f.family == "GillSans" and f.bold and abs(f.size - 12) < 0.3


def _level_info(line: Line) -> tuple[int, str, list[str]] | None:
    if not line.first.italic or line.first.family != "Cambria":
        return None
    text = line.text
    if m := LEVEL_RE.match(text):
        return int(m.group(1)), m.group(2), _classes(m.group(3))
    if m := CANTRIP_RE.match(text):
        return 0, m.group(1), _classes(m.group(2))
    return None


def _classes(text: str) -> list[str]:
    return [c.strip() for c in text.split(",") if c.strip()]


def _level_lines(lines: list[Line], i: int) -> int:
    """Number of italic lines after a heading that form the (possibly wrapped) level line."""
    n = 0
    while (
        i + n < len(lines) and lines[i + n].first.italic and lines[i + n].first.family == "Cambria"
    ):
        n += 1
        if lines[i + n - 1].text.endswith(")"):
            break
    return n


def _merged(lines: list[Line]) -> Line:
    first = lines[0]
    spans = [sp for line in lines for sp in line.spans]
    merged = Line(first.page, first.column, first.x, first.baseline, [])
    for line in lines:
        if merged.spans:
            merged.spans.append(type(spans[0])(" ", line.first.font, line.first.size))
        merged.spans.extend(line.spans)
    return merged


def split_spells(lines: list[Line]) -> list[tuple[Line, Line, list[Line]]]:
    """(heading, level line, body lines) per spell, in document order."""
    starts: list[tuple[int, int]] = []
    for i in range(len(lines) - 1):
        if not _is_heading(lines[i]):
            continue
        n = _level_lines(lines, i + 1)
        if n and _level_info(_merged(lines[i + 1 : i + 1 + n])) is not None:
            starts.append((i, n))
    out = []
    for k, (i, n) in enumerate(starts):
        end = starts[k + 1][0] if k + 1 < len(starts) else len(lines)
        out.append((lines[i], _merged(lines[i + 1 : i + 1 + n]), lines[i + 1 + n : end]))
    return out


# --- structured fields -------------------------------------------------------------------------


def parse_casting_time(text: str) -> dict[str, Any]:
    ritual = bool(re.search(r"\bor Ritual\b", text))
    main = re.sub(r"\s*or Ritual\b", "", text).strip()
    out: dict[str, Any] = {"text": text, "ritual": ritual}
    if main.startswith("Bonus Action"):
        out["unit"] = "bonus-action"
    elif main.startswith("Reaction"):
        out["unit"] = "reaction"
        if m := re.match(r"Reaction, which you take (.+)$", main):
            out["trigger"] = m.group(1)
    elif main.startswith("Action"):
        out["unit"] = "action"
    elif m := re.match(r"^(\d+) (minute|hour)s?$", main):
        out["unit"], out["amount"] = m.group(2), int(m.group(1))
    else:
        out["unit"] = "special"
    return out


def parse_range(text: str) -> dict[str, Any]:
    out: dict[str, Any] = {"text": text}
    if m := re.match(r"^Self(?: \((.+)\))?$", text):
        out["kind"] = "self"
        if m.group(1):
            out["area"] = m.group(1)
    elif text == "Touch":
        out["kind"] = "touch"
    elif m := re.match(r"^([\d,]+) (feet|foot|miles?|mile)$", text):
        n = int(m.group(1).replace(",", ""))
        out["kind"] = "distance"
        if m.group(2).startswith("mile"):
            out["miles"] = n
        else:
            out["feet"] = n
    elif text == "Sight":
        out["kind"] = "sight"
    elif text == "Unlimited":
        out["kind"] = "unlimited"
    else:
        out["kind"] = "special"
    return out


def parse_components(text: str) -> dict[str, Any]:
    m = re.match(r"^([VSM](?:, [VSM])*)(?: \((.+)\))?$", text)
    letters = set(m.group(1).split(", ")) if m else set()
    material = m.group(2) if m else None
    out: dict[str, Any] = {
        "text": text,
        "verbal": "V" in letters,
        "somatic": "S" in letters,
        "material": material if "M" in letters else None,
    }
    if material:
        if cost := re.search(r"worth ([\d,]+)\+? GP", material):
            out["materialCostGp"] = int(cost.group(1).replace(",", ""))
        out["materialConsumed"] = bool(re.search(r"\bconsumes?\b", material))
    return out


def parse_duration(text: str) -> dict[str, Any]:
    out: dict[str, Any] = {"text": text, "concentration": text.startswith("Concentration")}
    # "Concentration up to" (no comma) appears once in SRD 5.2.1 (Protection from Evil and Good).
    main = re.sub(r"^Concentration,? up to ", "", text)
    if m := re.match(r"^Up to (\d+) (round|minute|hour|day)s?$", main):
        out["unit"], out["amount"], out["upTo"] = m.group(2), int(m.group(1)), True
    elif main == "Instantaneous":
        out["unit"] = "instantaneous"
    elif main.startswith("Until dispelled"):
        out["unit"] = "until-dispelled"
        if "triggered" in main:
            out["orTriggered"] = True
    elif m := re.match(r"^(\d+) (round|minute|hour|day)s?$", main):
        out["unit"], out["amount"] = m.group(2), int(m.group(1))
    else:
        out["unit"] = "special"
    return out


# --- assembly ----------------------------------------------------------------------------------


def parse_spells(lines: list[Line], dehyph: Dehyphenator, pack: str) -> ParseResult:
    result = ParseResult()
    for heading, level_line, body in split_spells(lines):
        name = heading.text
        level, school, classes = _level_info(level_line)  # type: ignore[misc]
        props, rest, labels = read_properties(body, PROPERTY_LABELS)
        if "Component:" in labels:
            result.errata.append(f"{name} (p{heading.page}): label printed as “Component:”")
        if props.get("Duration", "").startswith("Concentration up to"):
            result.errata.append(
                f"{name} (p{heading.page}): “Concentration up to” is missing its comma"
            )
        missing = [p for p in ("Casting Time", "Range", "Components", "Duration") if p not in props]
        if missing:
            result.problems.append(f"{name} (p{heading.page}): missing {', '.join(missing)}")
        if school not in SCHOOLS:
            result.problems.append(f"{name} (p{heading.page}): unknown school {school!r}")

        # A summoning spell ends with the creature's stat block: a bold title followed by the
        # creature's italic "Large Beast, Unaligned" line. It is parsed by the monster parser.
        block_at = next(
            (
                i
                for i in range(len(rest) - 1)
                if rest[i].first.family == "GillSans"
                and rest[i].first.bold
                and rest[i].first.size >= 12
                and rest[i + 1].first.font.startswith("Optima-Italic")
            ),
            None,
        )
        if block_at is not None:
            title_line = rest[block_at]
            result.stat_blocks[f"{pack}:spell:{slug(name)}"] = (
                title_line.text,
                title_line.page,
                rest[block_at + 1 :],
            )
            rest = rest[:block_at]
        parsed = to_blocks(rest, dehyph)
        for line in parsed.skipped:
            result.problems.append(f"{name} (p{line.page}): skipped line {line.text[:60]!r}")
        if parsed.raw_blocks:
            result.problems.append(
                f"{name} (p{heading.page}): unrecognised lines in the description"
            )

        description: list[str] = []
        extra: dict[str, str] = {}
        for block in parsed.blocks:
            label = next((lab for lab in HIGHER_LEVEL_LABELS if block.startswith(lab)), None)
            if label:
                extra[HIGHER_LEVEL_LABELS[label]] = block[len(label) :].strip()
            else:
                description.append(block)

        spell: dict[str, Any] = {
            "kind": "dnd5e.spell",
            "schemaVersion": 1,
            "key": f"{pack}:spell:{slug(name)}",
            "name": name,
            "level": level,
            "school": school,
            "classes": classes,
            "castingTime": parse_casting_time(props.get("Casting Time", "")),
            "range": parse_range(props.get("Range", "")),
            "components": parse_components(props.get("Components", "")),
            "duration": parse_duration(props.get("Duration", "")),
            "description": "\n\n".join(description),
            **extra,
            "source": {"pack": pack, "page": heading.page},
        }
        for field_name in ("castingTime", "range", "duration"):
            value = spell[field_name]
            if value.get("unit", value.get("kind")) == "special" and value["text"] != "Special":
                result.problems.append(
                    f"{name}: {field_name} not structured: {spell[field_name]['text']!r}"
                )
        result.spells.append(spell)
    return result

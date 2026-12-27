"""Backgrounds, species and feats: entries with label lines and run-in labelled traits."""

import re
from dataclasses import dataclass, field
from typing import Any

from .blocks import read_properties, to_blocks
from .layout import Line
from .outline import Node
from .spells import slug
from .text import Dehyphenator

ABILITIES = ["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"]
SKILLS = [
    "Acrobatics", "Animal Handling", "Arcana", "Athletics", "Deception", "History", "Insight",
    "Intimidation", "Investigation", "Medicine", "Nature", "Perception", "Performance",
    "Persuasion", "Religion", "Sleight of Hand", "Stealth", "Survival",
]  # fmt: skip
LABEL_RE = re.compile(r"^\*\*\*(.+?)\.\*\*\*\s*(.*)$", re.S)


@dataclass
class Parsed:
    items: list[dict[str, Any]] = field(default_factory=list)
    problems: list[str] = field(default_factory=list)


def split_list(text: str) -> list[str]:
    """'Insight and Religion' / 'A, B, or C' → ['A', 'B', 'C']."""
    parts = re.split(r",\s*(?:or\s+|and\s+)?|\s+(?:or|and)\s+", text)
    return [p.strip() for p in parts if p.strip()]


def labelled(blocks: list[str]) -> tuple[list[str], list[dict[str, str]]]:
    """Split blocks into leading intro blocks and ***Label.***-introduced entries; blocks after a
    label (tables, further paragraphs) belong to that entry."""
    intro: list[str] = []
    entries: list[dict[str, str]] = []
    for block in blocks:
        if m := LABEL_RE.match(block):
            entries.append({"name": m.group(1), "description": m.group(2)})
        elif entries:
            entries[-1]["description"] += "\n\n" + block
        else:
            intro.append(block)
    return intro, entries


def _entries(section: Node) -> list[Node]:
    return [c for c in section.children if c.size == 12.0]


# --- backgrounds -------------------------------------------------------------------------------

BACKGROUND_LABELS = {
    "Ability Scores:": "abilityScores",
    "Feat:": "feat",
    "Skill Proficiencies:": "skills",
    "Tool Proficiency:": "tool",
    "Equipment:": "equipment",
}


def parse_backgrounds(section: Node, dehyph: Dehyphenator, pack: str) -> Parsed:
    out = Parsed()
    for node in _entries(section):
        props, rest, _ = read_properties(node.body, BACKGROUND_LABELS)
        missing = set(BACKGROUND_LABELS.values()) - props.keys()
        if missing:
            out.problems.append(
                f"Background {node.title} (p{node.page}): missing {sorted(missing)}"
            )
        feat_text = re.sub(r"\s*\(see “Feats”\)", "", props.get("feat", ""))
        feat_m = re.match(r"^(.+?)(?: \((.+)\))?$", feat_text)
        abilities = split_list(props.get("abilityScores", ""))
        skills = split_list(props.get("skills", ""))
        for a in abilities:
            if a not in ABILITIES:
                out.problems.append(f"Background {node.title}: unknown ability {a!r}")
        for s in skills:
            if s not in SKILLS:
                out.problems.append(f"Background {node.title}: unknown skill {s!r}")
        blocks = to_blocks(rest, dehyph)
        bg: dict[str, Any] = {
            "kind": "dnd5e.background",
            "schemaVersion": 1,
            "key": f"{pack}:background:{slug(node.title)}",
            "name": node.title,
            "abilityScores": abilities,
            "feat": {
                "text": props.get("feat", ""),
                "name": feat_m.group(1) if feat_m else feat_text,
                **({"option": feat_m.group(2)} if feat_m and feat_m.group(2) else {}),
            },
            "skills": skills,
            "tool": props.get("tool", ""),
            "equipment": parse_equipment_choice(props.get("equipment", "")),
            "source": {"pack": pack, "page": node.page},
        }
        if blocks.blocks:
            bg["description"] = "\n\n".join(blocks.blocks)
        out.items.append(bg)
    return out


def parse_equipment_choice(text: str) -> dict[str, Any]:
    """'Choose A or B: (A) Greataxe, …, and 15 GP; or (B) 75 GP' → options with their items."""
    out: dict[str, Any] = {"text": text}
    options = re.findall(r"\(([A-C])\)\s*(.+?)(?=;\s*or\s*\([A-C]\)|;\s*\([A-C]\)|$)", text)
    if options:
        out["options"] = [{"id": opt, "items": items.strip().rstrip(";")} for opt, items in options]
    return out


# --- species -----------------------------------------------------------------------------------

SPECIES_LABELS = {"Creature Type:": "creatureType", "Size:": "size", "Speed:": "speed"}


def parse_species(section: Node, dehyph: Dehyphenator, pack: str) -> Parsed:
    out = Parsed()
    for node in _entries(section):
        props, rest, _ = read_properties(node.body, SPECIES_LABELS)
        if set(SPECIES_LABELS.values()) - props.keys():
            out.problems.append(f"Species {node.title} (p{node.page}): missing properties")
        blocks = to_blocks(rest, dehyph)
        intro, traits = labelled(blocks.blocks)
        if not traits:
            out.problems.append(f"Species {node.title}: no traits found")
        speed = re.match(r"^(\d+) feet$", props.get("speed", ""))
        size_text = props.get("size", "")
        sizes = [
            s for s in ("Tiny", "Small", "Medium", "Large") if re.search(rf"\b{s}\b", size_text)
        ]
        out.items.append(
            {
                "kind": "dnd5e.species",
                "schemaVersion": 1,
                "key": f"{pack}:species:{slug(node.title)}",
                "name": node.title,
                "creatureType": props.get("creatureType", ""),
                "size": {"text": size_text, "options": sizes},
                "speed": {
                    "text": props.get("speed", ""),
                    **({"feet": int(speed.group(1))} if speed else {}),
                },
                **({"description": "\n\n".join(intro)} if intro else {}),
                "traits": traits,
                "source": {"pack": pack, "page": node.page},
            }
        )
        if not speed:
            out.problems.append(
                f"Species {node.title}: speed not structured: {props.get('speed')!r}"
            )
    return out


# --- feats ---------------------------------------------------------------------------------------

CATEGORY_RE = re.compile(
    r"^(Origin|General|Fighting Style|Epic Boon) Feat(?: \(Prerequisite: (.+)\))?$"
)


def _category_lines(body: list[Line]) -> tuple[str, list[Line]]:
    """The italic category line under a feat name; it can wrap inside its "(Prerequisite: …)"."""
    parts: list[str] = []
    i = 0
    while i < len(body) and body[i].first.italic and body[i].first.family == "Cambria":
        parts.append(body[i].text)
        i += 1
        text = " ".join(parts)
        if text.count("(") <= text.count(")"):
            break
    return " ".join(parts), body[i:]


def parse_feats(section: Node, dehyph: Dehyphenator, pack: str) -> Parsed:
    out = Parsed()
    for category_node in section.children:
        for node in _entries(category_node):
            category_text, rest = _category_lines(node.body)
            m = CATEGORY_RE.match(category_text)
            if not m:
                out.problems.append(f"Feat {node.title} (p{node.page}): category {category_text!r}")
                continue
            blocks = to_blocks(rest, dehyph).blocks
            repeatable = None
            body = []
            for block in blocks:
                if block.startswith("***Repeatable.***"):
                    repeatable = block[len("***Repeatable.***") :].strip()
                else:
                    body.append(block)
            feat: dict[str, Any] = {
                "kind": "dnd5e.feat",
                "schemaVersion": 1,
                "key": f"{pack}:feat:{slug(node.title)}",
                "name": node.title,
                "category": m.group(1),
                **({"prerequisite": m.group(2)} if m.group(2) else {}),
                "description": "\n\n".join(body),
                "repeatable": repeatable is not None,
                **({"repeatableText": repeatable} if repeatable else {}),
                "source": {"pack": pack, "page": node.page},
            }
            if f"{m.group(1)} Feats" != category_node.title:
                out.problems.append(
                    f"Feat {node.title}: {m.group(1)} feat under {category_node.title!r}"
                )
            out.items.append(feat)
    return out

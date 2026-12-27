"""Classes and subclasses.

Per class, SRD 5.2.1 has: "Core <Class> Traits" (key/value table), "Becoming a <Class> …"
(level 1 / multiclass rules), "<Class> Features" (full-width level table), "<Class> Class Features"
("Level N: Feature" entries), one "<Class> Subclass: <Name>" section, a spell list (parsed by
spell_lists.py), and for some classes option lists ("Metamagic Options").
"""

import re
from dataclasses import dataclass, field
from typing import Any

from .blocks import to_blocks
from .layout import Line, is_table_text, is_table_title
from .origins import ABILITIES, SKILLS, parse_equipment_choice, split_list
from .outline import Node
from .spells import slug
from .tables import Table, read_table
from .text import Dehyphenator

FEATURE_RE = re.compile(r"^Level (\d+): (.+)$")
CORE_KEYS = {
    "Primary Ability": "primaryAbility",
    "Hit Point Die": "hitPointDie",
    "Saving Throw Proficiencies": "savingThrows",
    "Skill Proficiencies": "skillProficiencies",
    "Weapon Proficiencies": "weaponProficiencies",
    "Tool Proficiencies": "toolProficiencies",
    "Armor Training": "armorTraining",
    "Starting Equipment": "startingEquipment",
}


@dataclass
class Parsed:
    classes: list[dict[str, Any]] = field(default_factory=list)
    subclasses: list[dict[str, Any]] = field(default_factory=list)
    problems: list[str] = field(default_factory=list)


def take_table(
    node: Node, title: str, dehyph: Dehyphenator, key_value: bool = False
) -> Table | None:
    """Find a titled table anywhere under `node`, parse it, and remove it from the body text."""
    for n in node.walk():
        for i, line in enumerate(n.body):
            if is_table_title(line) and line.text == title:
                j = i + 1
                while j < len(n.body) and is_table_text(n.body[j]):
                    j += 1
                table = read_table(title, n.body[i + 1 : j], dehyph, key_value=key_value)
                del n.body[i:j]
                return table
    return None


def _key_values(table: Table) -> dict[str, str]:
    """Two-column table whose labels can wrap ("Saving Throw" / "Proficiencies")."""
    rows: list[list[str]] = []
    for label, value in (r[:2] for r in table.rows):
        if rows and not value:
            rows[-1][0] = f"{rows[-1][0]} {label}"
        else:
            rows.append([label, value])
    return {label: value for label, value in rows}


def _markdown(lines: list[Line], dehyph: Dehyphenator) -> str:
    return "\n\n".join(to_blocks(lines, dehyph).blocks)


def _italic_prefix(body: list[Line]) -> tuple[str, list[Line]]:
    """Leading italic line(s): a subclass tagline or an option's "Prerequisite: …"/"Cost: …"."""
    parts: list[str] = []
    i = 0
    while i < len(body) and body[i].first.italic and not body[i].first.bold:
        parts.append(body[i].text)
        i += 1
    return " ".join(parts), body[i:]


def parse_core_traits(kv: dict[str, str], name: str, problems: list[str]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for label, value in kv.items():
        key = CORE_KEYS.get(label)
        if key is None:
            problems.append(f"{name}: unknown core trait {label!r}")
            continue
        out[key] = {"text": value}
    # Cross-references such as "(see “Playing the Game”)" are kept in the text, not parsed.
    plain = {k: re.sub(r"\s*\(see “[^”]+”\)", "", v["text"]) for k, v in out.items()}
    if m := re.match(r"^D(\d+) per \w+ level$", plain.get("hitPointDie", "")):
        out["hitPointDie"]["die"] = int(m.group(1))
    else:
        problems.append(f"{name}: hit point die not structured")
    if "startingEquipment" in out:
        out["startingEquipment"] = parse_equipment_choice(out["startingEquipment"]["text"])
    if "primaryAbility" in out:
        out["primaryAbility"]["abilities"] = [
            a for a in split_list(out["primaryAbility"]["text"]) if a in ABILITIES
        ]
    if "savingThrows" in out:
        saves = split_list(out["savingThrows"]["text"])
        out["savingThrows"]["abilities"] = saves
        if not saves or any(s not in ABILITIES for s in saves):
            problems.append(f"{name}: saving throws not structured: {saves}")
    if "skillProficiencies" in out:
        text = plain["skillProficiencies"]
        if m := re.match(r"^Choose (\d+):\s*(.+)$", text):
            options = split_list(m.group(2))
            out["skillProficiencies"].update(choose=int(m.group(1)), options=options)
            if any(s not in SKILLS for s in options):
                problems.append(f"{name}: unknown skills in {options}")
        elif m := re.match(r"^Choose any (\d+) skills?$", text):
            out["skillProficiencies"].update(choose=int(m.group(1)), options=list(SKILLS))
        else:
            problems.append(f"{name}: skill choice not structured: {text!r}")
    return out


def features_table(table: Table) -> dict[str, Any]:
    columns = [
        {"name": c, **({"group": g} if g else {})}
        for c, g in zip(table.columns, table.groups, strict=True)
    ]
    return {"columns": columns, "rows": table.rows}


def _features(
    node: Node, dehyph: Dehyphenator, who: str, problems: list[str]
) -> list[dict[str, Any]]:
    out = []
    for child in node.children:
        m = FEATURE_RE.match(child.title)
        if not m:
            problems.append(f"{who}: unexpected heading {child.title!r} (p{child.page})")
            continue
        out.append(
            {
                "level": int(m.group(1)),
                "name": m.group(2),
                "description": _markdown(child.body, dehyph),
                "page": child.page,
            }
        )
    return out


def _option_list(node: Node, dehyph: Dehyphenator) -> dict[str, Any]:
    options = []
    for child in node.children:
        meta, rest = _italic_prefix(child.body)
        blocks = to_blocks(rest, dehyph).blocks
        repeatable = next((b for b in blocks if b.startswith("***Repeatable.***")), None)
        option: dict[str, Any] = {
            "name": child.title,
            "description": "\n\n".join(b for b in blocks if b is not repeatable),
            "page": child.page,
        }
        if m := re.match(r"^Prerequisite: (.+)$", meta):
            option["prerequisite"] = m.group(1)
        elif m := re.match(r"^Cost: (.+)$", meta):
            option["cost"] = m.group(1)
        elif meta:
            option["note"] = meta
        if repeatable:
            option["repeatable"] = repeatable[len("***Repeatable.***") :].strip()
        options.append(option)
    return {"name": node.title, "description": _markdown(node.body, dehyph), "options": options}


def parse_class(node: Node, dehyph: Dehyphenator, pack: str) -> Parsed:
    out = Parsed()
    name = node.title
    key = f"{pack}:class:{slug(name)}"
    core = take_table(node, f"Core {name} Traits", dehyph, key_value=True)
    levels = take_table(node, f"{name} Features", dehyph)
    if core is None or levels is None:
        out.problems.append(f"{name}: core traits or features table not found")
        return out

    cls: dict[str, Any] = {
        "kind": "dnd5e.class",
        "schemaVersion": 1,
        "key": key,
        "name": name,
        "coreTraits": parse_core_traits(_key_values(core), name, out.problems),
        "featuresTable": features_table(levels),
        "features": [],
        "subclasses": [],
        "source": {"pack": pack, "page": node.page},
    }
    if intro := _markdown(node.body, dehyph):
        cls["description"] = intro
    for child in node.children:
        title = child.title
        if title.startswith("Becoming a") or title.startswith("Becoming an"):
            for part in child.children:
                field_name = {
                    "As a Level 1 Character": "asLevel1Character",
                    "As a Multiclass Character": "asMulticlassCharacter",
                }.get(part.title)
                if field_name:
                    cls[field_name] = _markdown(part.body, dehyph)
                else:
                    out.problems.append(f"{name}: unexpected {part.title!r} under {title!r}")
        elif title == f"{name} Class Features":
            if child.body:
                cls["featuresIntro"] = _markdown(child.body, dehyph)
            cls["features"] = _features(child, dehyph, name, out.problems)
        elif title.startswith(f"{name} Subclass:"):
            sub_name = title.split(":", 1)[1].strip()
            tagline, rest = _italic_prefix(child.body)
            sub = {
                "kind": "dnd5e.subclass",
                "schemaVersion": 1,
                "key": f"{pack}:subclass:{slug(sub_name)}",
                "name": sub_name,
                "class": key,
                "tagline": tagline,
                "description": _markdown(rest, dehyph),
                "features": _features(child, dehyph, sub_name, out.problems),
                "source": {"pack": pack, "page": child.page},
            }
            cls["subclasses"].append(sub["key"])
            out.subclasses.append(sub)
        elif title.endswith("Spell List"):
            continue  # parsed separately (spell_lists.py) and cross-checked with the spells
        elif title.endswith("Options"):
            cls.setdefault("optionLists", []).append(_option_list(child, dehyph))
        else:
            out.problems.append(f"{name}: unexpected section {title!r} (p{child.page})")
    out.classes.append(cls)
    return out


# --- cross-checks ------------------------------------------------------------------------------


def proficiency_bonus(level: int) -> int:
    return 2 + (level - 1) // 4


def check_class(cls: dict[str, Any], subclasses: list[dict[str, Any]]) -> list[str]:
    """Compare the features table with the feature descriptions (both from the PDF)."""
    problems = []
    name = cls["name"]
    table = cls["featuresTable"]
    cols = [c["name"] for c in table["columns"]]
    try:
        level_col, pb_col, feat_col = (
            cols.index("Level"),
            cols.index("Proficiency Bonus"),
            cols.index("Class Features"),
        )
    except ValueError:
        return [f"{name}: features table lacks Level / Proficiency Bonus / Class Features: {cols}"]
    if len(table["rows"]) != 20:
        problems.append(f"{name}: features table has {len(table['rows'])} rows, expected 20")

    described: dict[int, set[str]] = {}
    for f in cls["features"]:
        described.setdefault(f["level"], set()).add(f["name"])
    sub_levels = {f["level"] for s in subclasses for f in s["features"]}

    for row in table["rows"]:
        level = int(row[level_col])
        if row[pb_col] != f"+{proficiency_bonus(level)}":
            problems.append(f"{name} level {level}: proficiency bonus {row[pb_col]}")
        # "Action Surge (two uses)" → "Action Surge"; notes in brackets track repeated features.
        listed = {
            re.sub(r"\s*\(.*\)$", "", n).strip()
            for n in row[feat_col].split(",")
            if n.strip() and n.strip() != "—"
        }
        # "Subclass feature" rows, plus the level where the subclass is chosen ("Bard Subclass"),
        # must be exactly the levels at which the subclass has features.
        has_sub = "Subclass feature" in listed or f"{name} Subclass" in listed
        listed.discard("Subclass feature")
        if has_sub != (level in sub_levels):
            problems.append(
                f"{name} level {level}: table {'has' if has_sub else 'has no'} subclass feature, "
                f"subclass {'has' if level in sub_levels else 'has no'} feature at this level"
            )
        here = described.get(level, set())
        earlier = {n for lv, names in described.items() if lv < level for n in names}
        # A name listed again at a later level ("Ability Score Improvement" at 4, 8, 12…) is
        # described once, at its first level.
        if here - listed or listed - here - earlier:
            problems.append(
                f"{name} level {level}: table lists {sorted(listed)}, "
                f"descriptions have {sorted(described.get(level, set()))}"
            )
    return problems

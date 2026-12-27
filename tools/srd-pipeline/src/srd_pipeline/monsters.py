"""Monster stat blocks ("Monsters A–Z" and "Animals").

Stat block layout in SRD 5.2.1 (Optima for stat block text):
    <Name>                                       GillSans-SemiBold 14.77
    Large Aberration, Lawful Evil                Optima-Italic 9
    AC 17   Initiative +7 (17)                   Optima-Bold labels
    HP / Speed
    MOD SAVE header + three small-caps rows      Str 21 +5 +5  Dex 9 −1 +3  Con 15 +2 +2
    Skills / Senses / Languages / CR (and Resistances, Immunities, Gear…)
    Traits / Actions / Bonus Actions / Reactions / Legendary Actions   GillSans 12 (regular)
    entries: ***Name.*** text, with *Melee Attack Roll:*, *Hit:*, *Failure:* inline labels
"""

import re
from dataclasses import dataclass, field
from typing import Any

from .blocks import to_blocks
from .layout import Line
from .origins import labelled
from .outline import Node
from .spells import slug
from .text import Dehyphenator

TYPES = (
    "Aberration", "Beast", "Celestial", "Construct", "Dragon", "Elemental", "Fey", "Fiend",
    "Giant", "Humanoid", "Monstrosity", "Ooze", "Plant", "Undead",
)  # fmt: skip
SIZES = ("Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan")
LABELS = (
    "AC", "Initiative", "HP", "Speed", "Skills", "Senses", "Languages", "CR", "Resistances",
    "Vulnerabilities", "Immunities", "Gear",
)  # fmt: skip
SECTIONS = {
    "Traits": "traits",
    "Actions": "actions",
    "Bonus Actions": "bonusActions",
    "Reactions": "reactions",
    "Legendary Actions": "legendaryActions",
}
ABILITY_KEYS = {"Str": "str", "Dex": "dex", "Con": "con", "Int": "int", "Wis": "wis", "Cha": "cha"}
SKILL_ABILITY = {
    "Acrobatics": "dex", "Animal Handling": "wis", "Arcana": "int", "Athletics": "str",
    "Deception": "cha", "History": "int", "Insight": "wis", "Intimidation": "cha",
    "Investigation": "int", "Medicine": "wis", "Nature": "int", "Perception": "wis",
    "Performance": "cha", "Persuasion": "cha", "Religion": "int", "Sleight of Hand": "dex",
    "Stealth": "dex", "Survival": "wis",
}  # fmt: skip


@dataclass
class Rules:
    """Reference tables from the "Monsters" chapter intro, used to cross-check stat blocks."""

    xp_by_cr: dict[str, str]
    pb_by_cr: dict[str, int]
    hit_die_by_size: dict[str, int]


@dataclass
class Parsed:
    monsters: list[dict[str, Any]] = field(default_factory=list)
    problems: list[str] = field(default_factory=list)
    # (key, message) of arithmetic inconsistencies; reviewed ones become errata
    checks: list[tuple[str, str]] = field(default_factory=list)
    errata: list[str] = field(default_factory=list)  # typesetting slips, worked around


def _int(text: str) -> int:
    return int(text.replace(",", "").replace("−", "-").replace("–", "-"))


def cr_value(cr: str) -> float:
    if "/" in cr:
        a, b = cr.split("/")
        return int(a) / int(b)
    return float(cr)


def _pb_for(cr: str, rules: Rules) -> int | None:
    value = cr_value(cr)
    for rng, pb in rules.pb_by_cr.items():
        lo, _, hi = rng.partition("–")
        if cr_value(lo) <= value <= cr_value(hi or lo):
            return pb
    return None


# --- the top of the stat block -----------------------------------------------------------------


def parse_meta(text: str) -> dict[str, Any]:
    """'Large Aberration, Lawful Evil', 'Medium or Small Humanoid (Wizard), Neutral',
    'Medium Swarm of Tiny Beasts, Unaligned'."""
    body, _, alignment = text.rpartition(", ")
    out: dict[str, Any] = {"text": text, "alignment": alignment}
    if m := re.match(rf"^({'|'.join(SIZES)}) Swarm of ({'|'.join(SIZES)}) (\w+?)s?$", body):
        out.update(sizes=[m.group(1)], type=m.group(3), swarmOf=m.group(2))
        return out
    size_re = "|".join(SIZES)
    m = re.match(rf"^((?:{size_re})(?: or (?:{size_re}|Smaller))*) (.+)$", body)
    if not m:
        return out
    sizes = m.group(1).split(" or ")
    if sizes[-1] == "Smaller":  # "Huge or Smaller" (summoned creatures)
        sizes = list(SIZES[: SIZES.index(sizes[0]) + 1])
    out["sizes"] = sizes
    kinds = re.match(r"^(.+?)(?: \((.+)\))?$", m.group(2))
    if kinds:
        options = [t for t in re.split(r",? or |, ", kinds.group(1)) if t]
        if options and all(t in TYPES for t in options):
            out["type"] = options[0]
            if len(options) > 1:
                out["typeOptions"] = options  # "Celestial, Fey, or Fiend" (Find Steed)
        if kinds.group(2):
            out["tags"] = [t.strip() for t in kinds.group(2).split(",")]
    return out


def _labelled_values(lines: list[Line]) -> dict[str, str]:
    """'AC 17 Initiative +7 (17)' / 'HP 150 (20d10 + 40)' …: bold label runs start a value;
    other runs (and wrapped lines) extend the current one."""
    values: dict[str, str] = {}
    current: str | None = None
    for line in lines:
        for span in line.spans:
            text = span.text.strip()
            if span.bold and text in LABELS:
                current = text
                values[current] = ""
            elif current and text:
                values[current] = f"{values[current]} {text}".strip()
    return {k: re.sub(r"\s+", " ", v) for k, v in values.items()}


def parse_abilities(lines: list[Line]) -> dict[str, dict[str, int]]:
    text = " ".join(ln.text for ln in lines).replace("−", "-")
    out = {}
    # Saves are signed; one is printed without its sign (kept as printed, reported as erratum).
    for m in re.finditer(r"(Str|Dex|Con|Int|Wis|Cha)\s*(\d+)\s*([+-]\d+)\s*([+-]?\d+)", text):
        out[ABILITY_KEYS[m.group(1)]] = {
            "score": int(m.group(2)),
            "mod": int(m.group(3)),
            "save": int(m.group(4)),
        }
    return out


def parse_speed(text: str) -> dict[str, Any]:
    out: dict[str, Any] = {"text": text}
    for part in text.split(", "):
        if m := re.match(r"^(?:(Burrow|Climb|Fly|Swim) )?(\d+) ft\.( \(hover\))?", part):
            out[(m.group(1) or "walk").lower()] = int(m.group(2))
            if m.group(3):
                out["hover"] = True
    return out


def parse_cr(text: str) -> dict[str, Any]:
    """'10 (XP 5,900, or 7,200 in lair; PB +4)', '1/4 (XP 50; PB +2)', '0 (XP 0 or 10; PB +2)'."""
    out: dict[str, Any] = {"text": text}
    # A few stat blocks print "3 (700 XP; PB +2)" instead of "3 (XP 700; PB +2)".
    text = re.sub(r"^([\d/]+) \(([\d,]+) XP;", r"\1 (XP \2;", text)
    if m := re.match(
        r"^([\d/]+) \(XP ([\d,]+(?: or [\d,]+)?)(?:, or ([\d,]+) in lair)?; PB \+(\d+)\)$", text
    ):
        out["rating"] = m.group(1)
        out["xpText"] = m.group(2)
        out["xp"] = _int(m.group(2).split(" or ")[0])
        if m.group(3):
            out["xpInLair"] = _int(m.group(3))
        out["proficiencyBonus"] = int(m.group(4))
    return out


def parse_hp(text: str) -> dict[str, Any]:
    out: dict[str, Any] = {"text": text}
    if m := re.match(r"^(\d+) \((\d+)d(\d+)(?: ([+−-]) (\d+))?\)$", text):
        bonus = int(m.group(5) or 0) * (-1 if m.group(4) in ("−", "-") else 1)
        out.update(average=int(m.group(1)), dice=int(m.group(2)), die=int(m.group(3)), bonus=bonus)
    elif re.match(r"^\d+$", text):
        out["average"] = int(text)
    return out


def _skills(text: str) -> list[dict[str, Any]]:
    out = []
    for part in text.split(", "):
        if m := re.match(r"^(.+?) ([+−-]\d+)$", part.strip()):
            out.append({"name": m.group(1), "bonus": _int(m.group(2))})
    return out


# --- actions -----------------------------------------------------------------------------------

USES_RE = re.compile(r"^(.+?) \((Recharge [^)]+|\d+/Day(?:[^)]*)|Costs \d+ Actions)\)$")


# Typesetting slips in a few attack lines; fixed only in the copy used to extract structure.
ATTACK_SLIPS = [
    (
        r"^\*Melee\* \*Attack Roll:\*",
        "*Melee Attack Roll:*",
        "“Melee Attack Roll” set as two italic runs",
    ),
    (r"\*Hit\*:", "*Hit:*", "colon after “Hit” not italic"),
    (r"(ft\.) Hit:", r"\1 *Hit:*", "“Hit:” not italic"),
    (r"^(\*[\w ]+Attack Roll:\* [+−-]\d+) to hit,", r"\1,", "old “to hit” wording"),
]


def parse_entry(entry: dict[str, str], errata: list[str], who: str) -> dict[str, Any]:
    """Add structured attack / save / usage info to a ***Name.*** entry."""
    out: dict[str, Any] = dict(entry)
    if m := USES_RE.match(entry["name"]):
        out["usage"] = m.group(2)
    desc = entry["description"]
    for pattern, replacement, note in ATTACK_SLIPS:
        fixed = re.sub(pattern, replacement, desc, count=1)
        if fixed != desc:
            errata.append(f"{who}, {entry['name']}: {note}")
            desc = fixed
    attack_re = (
        r"^\*(Melee|Ranged|Melee or Ranged) Attack Roll:\* ([+−-]\d+)"
        r"(?: \(([^)]*)\))?, (.+?)\. \*Hit:\* (.+)"  # "+5 (with Advantage if …), reach 5 ft."
    )
    if m := re.match(attack_re, desc, re.S):
        attack: dict[str, Any] = {
            "type": m.group(1).lower().replace(" or ", "-or-"),
            "bonus": _int(m.group(2)),
        }
        if m.group(3):
            attack["condition"] = m.group(3)
        if r := re.search(r"reach (\d+) ft", m.group(4)):
            attack["reach"] = int(r.group(1))
        if r := re.search(r"range (\d+)(?:/(\d+))? ft", m.group(4)):
            attack["range"] = {
                "normal": int(r.group(1)),
                **({"long": int(r.group(2))} if r.group(2) else {}),
            }
        if d := re.match(r"(\d+) \(([^)]+)\) (\w+) damage", m.group(5)):
            attack["damage"] = {
                "average": int(d.group(1)),
                "formula": d.group(2),
                "type": d.group(3),
            }
        elif d := re.match(r"(\d+) (\w+) damage", m.group(5)):
            attack["damage"] = {"average": int(d.group(1)), "type": d.group(2)}  # flat damage
        out["attack"] = attack
    elif m := re.match(r"^\*(\w+) Saving Throw:\* DC (\d+)", desc):
        out["save"] = {"ability": m.group(1), "dc": int(m.group(2))}
    return out


def _sections(lines: list[Line]) -> tuple[list[Line], dict[str, list[Line]]]:
    """Split a stat block body at its section titles (GillSans 12, regular weight)."""
    head: list[Line] = []
    parts: dict[str, list[Line]] = {}
    current: list[Line] = head
    for line in lines:
        f = line.first
        if (
            f.family == "GillSans"
            and not f.bold
            and abs(f.size - 12) < 0.3
            and line.text in SECTIONS
        ):
            current = parts.setdefault(SECTIONS[line.text], [])
        else:
            current.append(line)
    return head, parts


def parse_stat_block(
    node: Node,
    group: str | None,
    dehyph: Dehyphenator,
    pack: str,
    errata: list[str],
    summoned: bool = False,
) -> tuple[dict[str, Any], list[str]]:
    problems: list[str] = []
    name = node.title
    head, parts = _sections(node.body)
    meta_line = next((ln for ln in head if ln.first.italic), None)
    ability_lines = [ln for ln in head if "-SC" in ln.first.font]
    label_lines = [
        ln
        for ln in head
        if ln is not meta_line and ln not in ability_lines and ln.first.family == "Optima"
    ]
    values = _labelled_values(label_lines)
    # Summoned creatures (stat blocks inside spells) act on their caster's turn: no Initiative.
    required = (
        ("AC", "HP", "Speed", "CR") if summoned else ("AC", "Initiative", "HP", "Speed", "CR")
    )
    for label in required:
        if label not in values:
            problems.append(f"{name} (p{node.page}): missing {label}")

    ac_m = re.match(r"^(\d+)(?: (.+))?$", values.get("AC", ""))
    init_m = re.match(r"^([+−-]\d+) \((\d+)\)$", values.get("Initiative", ""))
    senses = values.get("Senses", "")
    pp = re.search(r"Passive Perception (\d+)", senses)
    monster: dict[str, Any] = {
        "kind": "dnd5e.monster",
        "schemaVersion": 1,
        "key": f"{pack}:monster:{slug(name)}",
        "name": name,
        **({"group": group} if group and group != name else {}),
        "meta": parse_meta(meta_line.text if meta_line else ""),
        "armorClass": {
            "text": values.get("AC", ""),
            **({"value": int(ac_m.group(1))} if ac_m else {}),
            **({"note": ac_m.group(2)} if ac_m and ac_m.group(2) else {}),
        },
        "initiative": {
            "text": values.get("Initiative", ""),
            **({"bonus": _int(init_m.group(1)), "score": int(init_m.group(2))} if init_m else {}),
        },
        "hitPoints": parse_hp(values.get("HP", "")),
        "speed": parse_speed(values.get("Speed", "")),
        "abilities": parse_abilities(ability_lines),
    }
    if "Skills" in values:
        monster["skills"] = {"text": values["Skills"], "entries": _skills(values["Skills"])}
    for label, key in (("Resistances", "resistances"), ("Vulnerabilities", "vulnerabilities"),
                       ("Immunities", "immunities"), ("Gear", "gear"),
                       ("Languages", "languages")):  # fmt: skip
        if label in values:
            monster[key] = values[label]
    monster["senses"] = {"text": senses, **({"passivePerception": int(pp.group(1))} if pp else {})}
    monster["challenge"] = parse_cr(values.get("CR", ""))
    if re.match(r"^[\d/]+ \([\d,]+ XP;", values.get("CR", "")):
        errata.append(
            f"{name} (p{node.page}): CR line printed as “{values['CR']}” (XP after the number)"
        )
    if re.search(
        r"(?:Str|Dex|Con|Int|Wis|Cha)\s*\d+\s*[+−-]\d+\s+\d+",
        " ".join(ln.text for ln in ability_lines),
    ):
        errata.append(f"{name} (p{node.page}): a saving throw is printed without its sign")

    for key, lines in parts.items():
        blocks = to_blocks(lines, dehyph)
        if blocks.raw_blocks:
            problems.append(f"{name}: unrecognised lines in {key}")
        fixed = []
        for block in blocks.blocks:
            if m := re.match(r"^\*\*\*([^*]+?)\*\*\*\.", block):
                errata.append(
                    f"{name} (p{node.page}): full stop printed "
                    f"outside the bold label “{m.group(1)}”"
                )
                block = f"***{m.group(1)}.***" + block[m.end() :]
            fixed.append(block)
        intro, entries = labelled(fixed)
        if key == "legendaryActions":
            uses = re.match(
                r"^\*?Legendary Action Uses: (\d+)(?: \((\d+) in Lair\))?",
                intro[0] if intro else "",
            )
            monster[key] = {
                "intro": "\n\n".join(intro),
                **({"uses": int(uses.group(1))} if uses else {}),
                **({"usesInLair": int(uses.group(2))} if uses and uses.group(2) else {}),
                "entries": [parse_entry(e, errata, name) for e in entries],
            }
        else:
            if intro:
                problems.append(f"{name}: text before the first entry in {key}: {intro[0][:50]!r}")
            monster[key] = [parse_entry(e, errata, name) for e in entries]
    monster["source"] = {"pack": pack, "page": node.page}
    return monster, problems


# --- cross-checks ------------------------------------------------------------------------------


def dice_average(formula: str) -> int | None:
    """'2d6 + 5' → 12 (rounded down, as stat blocks do); None if not a simple formula."""
    m = re.fullmatch(r"(\d+)d(\d+)(?: ([+−-]) (\d+))?", formula.strip())
    if not m:
        return None
    bonus = int(m.group(4) or 0) * (-1 if m.group(3) in ("−", "-") else 1)
    return int(m.group(1)) * (int(m.group(2)) + 1) // 2 + bonus


def check_monster(m: dict[str, Any], rules: Rules) -> list[tuple[str, str]]:
    """Arithmetic consistency of a stat block, against the chapter's own reference tables."""
    out: list[tuple[str, str]] = []
    name = m["name"]

    def flag(check: str, message: str) -> None:
        out.append((f"{name}:{check}", message))

    abilities = m["abilities"]
    if set(abilities) != set(ABILITY_KEYS.values()):
        flag("abilities", f"abilities found: {sorted(abilities)}")
        return out
    cr = m["challenge"]
    pb = cr.get("proficiencyBonus")
    rating = cr.get("rating")
    if rating is None or pb is None:
        flag("cr", f"CR not structured: {cr['text']!r}")
        return out
    if _pb_for(rating, rules) != pb:
        flag("pb", f"PB +{pb} but the PB table gives +{_pb_for(rating, rules)} for CR {rating}")
    expected_xp = rules.xp_by_cr.get(rating)
    if expected_xp is not None and cr["xpText"] not in expected_xp.split(" or "):
        flag("xp", f"XP {cr['xpText']} but the XP table gives {expected_xp} for CR {rating}")

    for key, a in abilities.items():
        if a["mod"] != (a["score"] - 10) // 2:
            flag(f"{key}-mod", f"{key.title()} {a['score']} has modifier {a['mod']:+d}")
        if a["save"] not in (a["mod"], a["mod"] + pb):
            flag(
                f"{key}-save",
                f"{key.title()} save {a['save']:+d} is neither "
                f"{a['mod']:+d} nor {a['mod'] + pb:+d}",
            )

    hp = m["hitPoints"]
    if "dice" in hp:
        if hp["average"] != hp["dice"] * (hp["die"] + 1) // 2 + hp["bonus"]:
            flag(
                "hp",
                f"HP {hp['text']}: average should be "
                f"{hp['dice'] * (hp['die'] + 1) // 2 + hp['bonus']}",
            )
        if hp["bonus"] != hp["dice"] * abilities["con"]["mod"]:
            flag(
                "hp-con",
                f"HP bonus {hp['bonus']} ≠ {hp['dice']} × "
                f"Con modifier {abilities['con']['mod']:+d}",
            )
        size = m["meta"].get("sizes", [None])[0]
        if size in rules.hit_die_by_size and hp["die"] != rules.hit_die_by_size[size]:
            flag(
                "hp-die",
                f"{size} creature with d{hp['die']} Hit Dice "
                f"(table: d{rules.hit_die_by_size[size]})",
            )

    init = m["initiative"]
    if "bonus" in init:
        if init["score"] != 10 + init["bonus"]:
            flag("initiative", f"Initiative {init['text']}: score should be {10 + init['bonus']}")
        dex = abilities["dex"]["mod"]
        if init["bonus"] not in (dex, dex + pb, dex + 2 * pb):
            flag(
                "initiative-bonus",
                f"Initiative {init['bonus']:+d} isn't Dex {dex:+d} (+ PB or 2 × PB)",
            )

    skills = {s["name"]: s["bonus"] for s in m.get("skills", {}).get("entries", [])}
    for skill, bonus in skills.items():
        ability = SKILL_ABILITY.get(skill)
        if ability is None:
            flag(f"skill-{slug(skill)}", f"unknown skill {skill!r}")
        elif bonus not in (abilities[ability]["mod"] + pb, abilities[ability]["mod"] + 2 * pb):
            flag(
                f"skill-{slug(skill)}",
                f"{skill} {bonus:+d} isn't {ability.title()} "
                f"{abilities[ability]['mod']:+d} + PB or 2 × PB",
            )
    mods = {a["mod"] for a in abilities.values()}
    for section in ("actions", "bonusActions", "reactions"):
        for entry in m.get(section, []):
            attack = entry.get("attack")
            if not attack:
                continue
            if attack["bonus"] - pb not in mods:
                flag(
                    f"attack-{slug(entry['name'])}",
                    f"{entry['name']}: attack {attack['bonus']:+d} "
                    f"isn't any ability modifier + PB {pb:+d}",
                )
            dmg = attack.get("damage")
            formula = dmg.get("formula") if dmg else None
            if (
                dmg
                and formula
                and (avg := dice_average(formula)) is not None
                and avg != dmg["average"]
            ):
                flag(
                    f"damage-{slug(entry['name'])}",
                    f"{entry['name']}: damage {dmg['average']} "
                    f"({dmg['formula']}) should average {avg}",
                )
    passive = m["senses"].get("passivePerception")
    if passive is not None:
        expected = 10 + skills.get("Perception", abilities["wis"]["mod"])
        if passive != expected:
            flag("passive-perception", f"Passive Perception {passive}, expected {expected}")
    return out


def parse_monsters(
    az: Node, animals: Node, rules: Rules, dehyph: Dehyphenator, pack: str
) -> Parsed:
    out = Parsed()
    blocks: list[tuple[Node, str | None]] = []
    for group in az.children:
        for block in group.children:
            blocks.append((block, group.title))
    blocks += [(block, "Animals") for block in animals.children]
    for node, group in blocks:
        monster, problems = parse_stat_block(node, group, dehyph, pack, out.errata)
        out.problems += problems
        out.checks += check_monster(monster, rules)
        out.monsters.append(monster)
    keys = [m["key"] for m in out.monsters]
    for key in {k for k in keys if keys.count(k) > 1}:
        out.problems.append(f"Duplicate monster key {key}")
    return out

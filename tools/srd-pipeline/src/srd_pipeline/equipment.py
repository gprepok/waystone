"""The Equipment chapter: weapons, armor, tools, adventuring gear, mounts, vehicles and services.

Everything becomes a `dnd5e.item` with a category, printed cost and weight (plus copper / pound
values for maths) and an optional typed block (weapon, armor, tool, mount, vessel). Weapon
properties and masteries become `dnd5e.weapon-property` reference entries.
"""

import re
from dataclasses import dataclass, field
from typing import Any

from .blocks import read_properties, to_blocks
from .classes import take_table
from .origins import ABILITIES
from .outline import Node
from .spells import slug
from .tables import Table
from .text import Dehyphenator

COPPER = {"CP": 1, "SP": 10, "EP": 50, "GP": 100, "PP": 1000}
HEADING_COST_RE = re.compile(r"^(.+?) \((Varies|Free|[\d,]+ (?:CP|SP|EP|GP|PP)[^)]*)\)$")


@dataclass
class Parsed:
    items: list[dict[str, Any]] = field(default_factory=list)
    properties: list[dict[str, Any]] = field(default_factory=list)
    problems: list[str] = field(default_factory=list)


# --- values ------------------------------------------------------------------------------------


def parse_cost(text: str) -> dict[str, Any]:
    """'1 SP' → 10 cp; '2 GP per day' → 200 cp per day; 'Varies'/'Free' kept as text."""
    out: dict[str, Any] = {"text": text}
    if m := re.match(r"^([\d,]+) (CP|SP|EP|GP|PP)(?: (per .+))?$", text):
        out["cp"] = int(m.group(1).replace(",", "")) * COPPER[m.group(2)]
        if m.group(3):
            out["per"] = m.group(3)[len("per ") :]
    elif text == "Free":
        out["cp"] = 0
    return out


def _number(text: str) -> float | None:
    """'1/2' → 0.5, '1½' → 1.5, '1,320' → 1320."""
    text = text.replace(",", "")
    if m := re.match(r"^(\d*)½$", text):
        return (int(m.group(1)) if m.group(1) else 0) + 0.5
    if m := re.match(r"^(\d+)/(\d+)$", text):
        return int(m.group(1)) / int(m.group(2))
    if re.match(r"^\d+(\.\d+)?$", text):
        value = float(text)
        return int(value) if value.is_integer() else value
    return None


def parse_weight(text: str) -> dict[str, Any]:
    """'2 lb.' → 2; '5 lb. (full)'; '—' (negligible) → 0; 'Varies' kept as text."""
    out: dict[str, Any] = {"text": text}
    if text == "—":
        out["lb"] = 0
    elif m := re.match(r"^([\d,½/]+) lb\.(?: \((.+)\))?$", text):
        value = _number(m.group(1))
        if value is not None:
            out["lb"] = value
        if m.group(2):
            out["note"] = m.group(2)
    return out


def split_outside_parens(text: str) -> list[str]:
    parts, depth, cur = [], 0, ""
    for ch in text:
        depth += ch == "("
        depth -= ch == ")"
        if ch == "," and depth == 0:
            parts.append(cur.strip())
            cur = ""
        else:
            cur += ch
    if cur.strip():
        parts.append(cur.strip())
    return parts


def parse_weapon_property(text: str) -> dict[str, Any]:
    """'Thrown (Range 20/60)', 'Ammunition (Range 80/320; Arrow)', 'Versatile (1d8)'."""
    m = re.match(r"^([\w-]+(?: [\w-]+)?)(?: \((.+)\))?$", text)
    if not m:
        return {"name": text}
    out: dict[str, Any] = {"name": m.group(1)}
    detail = m.group(2)
    if detail:
        if r := re.search(r"Range (\d+)/(\d+)", detail):
            out["range"] = {"normal": int(r.group(1)), "long": int(r.group(2))}
        if ";" in detail:
            out["ammunition"] = detail.split(";", 1)[1].strip()
        if v := re.fullmatch(r"(\d+d\d+)", detail):
            out["damage"] = v.group(1)
    return out


def _item(pack: str, name: str, category: str, page: int, **fields: Any) -> dict[str, Any]:
    return {
        "kind": "dnd5e.item",
        "schemaVersion": 1,
        "key": f"{pack}:item:{slug(name)}",
        "name": name,
        "category": category,
        **{k: v for k, v in fields.items() if v is not None},
        "source": {"pack": pack, "page": page},
    }


def _md(node: Node, dehyph: Dehyphenator) -> str:
    return "\n\n".join(to_blocks(node.body, dehyph).blocks)


# --- weapons and armor -------------------------------------------------------------------------


def parse_weapons(chapter: Node, dehyph: Dehyphenator, pack: str, out: Parsed) -> None:
    weapons = chapter.child("Weapons")
    for section, kind in (("Properties", "property"), ("Mastery Properties", "mastery")):
        for node in weapons.child(section).children:
            out.properties.append(
                {
                    "kind": "dnd5e.weapon-property",
                    "schemaVersion": 1,
                    "key": f"{pack}:weapon-{kind}:{slug(node.title)}",
                    "name": node.title,
                    "type": kind,
                    "description": _md(node, dehyph),
                    "source": {"pack": pack, "page": node.page},
                }
            )
    table = take_table(chapter, "Weapons", dehyph)
    if table is None:
        out.problems.append("Weapons table not found")
        return
    group = ""
    for row, italic in zip(table.rows, table.italic_rows, strict=True):
        name, damage, props, mastery, weight, cost = row
        if italic:
            group = name  # "Simple Melee Weapons"
            continue
        m = re.match(r"^(Simple|Martial) (Melee|Ranged) Weapons$", group)
        if not m:
            out.problems.append(f"Weapon {name}: unknown group {group!r}")
            continue
        dmg = re.match(r"^(\d+d\d+|\d+) (\w+)$", damage)
        properties = (
            [] if props == "—" else [parse_weapon_property(p) for p in split_outside_parens(props)]
        )
        out.items.append(
            _item(
                pack,
                name,
                "weapon",
                table.page,
                cost=parse_cost(cost),
                weight=parse_weight(weight),
                weapon={
                    "category": m.group(1),
                    "type": m.group(2),
                    "damage": {
                        "text": damage,
                        **({"dice": dmg.group(1), "type": dmg.group(2)} if dmg else {}),
                    },
                    "propertiesText": props,
                    "properties": properties,
                    "mastery": mastery,
                },
            )  # fmt: skip
        )
        if not dmg:
            out.problems.append(f"Weapon {name}: damage not structured: {damage!r}")


def parse_armor_class(text: str) -> dict[str, Any]:
    out: dict[str, Any] = {"text": text}
    if m := re.match(r"^\+(\d+)$", text):
        out["bonus"] = int(m.group(1))
    elif m := re.match(r"^(\d+)(?: \+ Dex modifier(?: \(max (\d+)\))?)?$", text):
        out["base"] = int(m.group(1))
        out["addDex"] = "Dex modifier" in text
        if m.group(2):
            out["maxDex"] = int(m.group(2))
    return out


def parse_armor(chapter: Node, dehyph: Dehyphenator, pack: str, out: Parsed) -> None:
    table = take_table(chapter, "Armor", dehyph)
    if table is None:
        out.problems.append("Armor table not found")
        return
    group, don = "", ""
    for row, italic in zip(table.rows, table.italic_rows, strict=True):
        name, ac, strength, stealth, weight, cost = row
        if italic:
            m = re.match(r"^(Light|Medium|Heavy) Armor \((.+)\)$|^(Shield) \((.+)\)$", name)
            if not m:
                out.problems.append(f"Armor group not recognised: {name!r}")
                continue
            group, don = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
            continue
        armor_class = parse_armor_class(ac)
        if "base" not in armor_class and "bonus" not in armor_class:
            out.problems.append(f"Armor {name}: AC not structured: {ac!r}")
        str_m = re.match(r"^Str (\d+)$", strength)
        out.items.append(
            _item(
                pack,
                name,
                "armor",
                table.page,
                cost=parse_cost(cost),
                weight=parse_weight(weight),
                armor={
                    "category": group,
                    "donDoff": don,
                    "armorClass": armor_class,
                    "strength": {
                        "text": strength,
                        **({"minimum": int(str_m.group(1))} if str_m else {}),
                    },
                    "stealthDisadvantage": stealth == "Disadvantage",
                },
            )  # fmt: skip
        )


# --- tools -------------------------------------------------------------------------------------

TOOL_LABELS = {
    "Ability:": "ability",
    "Utilize:": "utilize",
    "Craft:": "craft",
    "Variants:": "variants",
}


def parse_tools(chapter: Node, dehyph: Dehyphenator, pack: str, out: Parsed) -> None:
    for section in ("Artisan’s Tools", "Other Tools"):
        for node in chapter.child("Tools").child(section).children:
            m = HEADING_COST_RE.match(node.title)
            if not m:
                out.problems.append(f"Tool heading not recognised: {node.title!r}")
                continue
            props, rest, _ = read_properties(node.body, TOOL_LABELS)
            # "Ability: Intelligence Weight: 8 lb." shares one line.
            ability, _, weight = props.get("ability", "").partition("Weight:")
            ability = ability.strip()
            if ability not in ABILITIES:
                out.problems.append(f"Tool {m.group(1)}: ability {ability!r}")
            tool: dict[str, Any] = {
                "type": "artisan" if section == "Artisan’s Tools" else "other",
                "ability": ability,
                "utilize": props.get("utilize", ""),
            }
            if "craft" in props:
                tool["craft"] = [c for c in split_outside_parens(props["craft"]) if c]
            if "variants" in props:
                tool["variants"] = props["variants"]
            description = "\n\n".join(to_blocks(rest, dehyph).blocks)
            out.items.append(
                _item(
                    pack,
                    m.group(1),
                    "tool",
                    node.page,
                    cost=parse_cost(m.group(2)),
                    weight=parse_weight(weight.strip() or "—"),
                    description=description or None,
                    tool=tool,
                )  # fmt: skip
            )


# --- adventuring gear --------------------------------------------------------------------------

SUBTABLES = {
    "Ammunition": "ammunition",
    "Arcane Focuses": "arcane-focus",
    "Druidic Focuses": "druidic-focus",
    "Holy Symbols": "holy-symbol",
}


def parse_gear(chapter: Node, dehyph: Dehyphenator, pack: str, out: Parsed) -> None:
    gear = chapter.child("Adventuring Gear")
    sub_items: list[dict[str, Any]] = []
    for title, category in SUBTABLES.items():
        table = take_table(gear, title, dehyph)
        if table is None:
            out.problems.append(f"{title} table not found")
            continue
        cols = table.columns
        for row in table.rows:
            cell = dict(zip(cols, row, strict=True))
            name = row[0]
            extra = {}
            if category == "ammunition":
                extra = {"ammunition": {"amount": int(cell["Amount"]), "storage": cell["Storage"]}}
            sub_items.append(
                _item(
                    pack,
                    name,
                    category,
                    table.page,
                    cost=parse_cost(cell["Cost"]),
                    weight=parse_weight(cell["Weight"]),
                    **extra,
                )  # fmt: skip
            )
    table = take_table(gear, "Adventuring Gear", dehyph)
    if table is None:
        out.problems.append("Adventuring Gear table not found")
        return
    listed = {row[0]: row for row in table.rows}
    entries = {}
    for node in gear.children:
        # "Spell Scroll (Cantrip, 30 GP; Level 1, 50 GP)": one description for several items.
        if variants := re.match(
            r"^(.+?) \(((?:[^,;()]+, [\d,]+ (?:CP|SP|GP);? ?)+)\)$", node.title
        ):
            for variant in variants.group(2).split(";"):
                label, cost = (v.strip() for v in variant.split(","))
                entries[f"{variants.group(1)} ({label})"] = (cost, node)
            continue
        m = HEADING_COST_RE.match(node.title)
        if not m:
            out.problems.append(f"Gear heading not recognised: {node.title!r}")
            continue
        entries[m.group(1)] = (m.group(2), node)
    for name in listed.keys() - entries.keys():
        out.problems.append(f"Gear {name!r} is in the table but has no description")
    for name in entries.keys() - listed.keys():
        out.problems.append(f"Gear {name!r} has a description but isn't in the table")
    for name, (heading_cost, node) in entries.items():
        if name not in listed:
            continue
        _, weight, cost = listed[name]
        if heading_cost != cost:
            out.problems.append(
                f"Gear {name}: cost {heading_cost!r} in its heading, {cost!r} in the table"
            )
        out.items.append(
            _item(
                pack,
                name,
                "gear",
                node.page,
                cost=parse_cost(cost),
                weight=parse_weight(weight),
                description=_md(node, dehyph),
            )  # fmt: skip
        )
    out.items.extend(sub_items)


# --- mounts, vehicles, services ----------------------------------------------------------------


def parse_mounts_and_vehicles(chapter: Node, dehyph: Dehyphenator, pack: str, out: Parsed) -> None:
    section = chapter.child("Mounts and Vehicles")
    mounts = take_table(section, "Mounts and Other Animals", dehyph)
    tack = take_table(section, "Tack, Harness, and Drawn Vehicles", dehyph)
    ships = take_table(section, "Airborne and Waterborne Vehicles", dehyph)
    if not (mounts and tack and ships):
        out.problems.append("Mounts and vehicles tables not found")
        return
    for name, capacity, cost in mounts.rows:
        cap = re.match(r"^([\d,]+) lb\.$", capacity)
        out.items.append(
            _item(
                pack,
                name,
                "mount",
                mounts.page,
                cost=parse_cost(cost),
                mount={
                    "carryingCapacity": {
                        "text": capacity,
                        **({"lb": _number(cap.group(1))} if cap else {}),
                    }
                },
            )  # fmt: skip
        )
    group, group_x = "", 0.0
    for (name, weight, cost), x in zip(tack.rows, tack.row_x, strict=True):
        if not cost:
            group, group_x = name, x  # "Saddle", with indented variants below
            continue
        if group and x > group_x + 3:
            name = f"{group}, {name}"  # "Saddle, Riding"
        else:
            group = ""
        out.items.append(
            _item(pack, name, "tack", tack.page, cost=parse_cost(cost), weight=parse_weight(weight))
        )
    for row in ships.rows:
        cell = dict(zip(ships.columns, row, strict=True))
        out.items.append(
            _item(
                pack,
                row[0],
                "vessel",
                ships.page,
                cost=parse_cost(cell["Cost"]),
                vessel={
                    "speed": cell["Speed"],
                    "crew": cell["Crew"],
                    "passengers": cell["Passengers"],
                    "cargoTons": cell["Cargo (Tons)"],
                    "armorClass": cell["AC"],
                    "hitPoints": cell["HP"],
                    "damageThreshold": cell["Damage Threshold"],
                },
            )  # fmt: skip
        )


def _side_by_side(table: Table) -> list[tuple[str, str, str]]:
    """Two-column price lists ('Item | Cost | Item | Cost'), possibly continued under a repeated
    header: read part 1 left, part 1 right, part 2 left… Rows without a cost (italic or not)
    are group labels for the rows below them. Returns (group, item, cost)."""
    out: list[tuple[str, str, str]] = []
    group = ""  # one continuous list: a group carries on into the next half or part
    for part in sorted(set(table.row_parts)):
        rows = [r for r, p in zip(table.rows, table.row_parts, strict=True) if p == part]
        for half in (0, 2):
            for row in rows:
                item, cost = row[half], row[half + 1]
                if not item:
                    continue
                if not cost:
                    group = item
                else:
                    out.append((group, item, cost))
    return out


def parse_services(chapter: Node, dehyph: Dehyphenator, pack: str, out: Parsed) -> None:
    for node in chapter.child("Lifestyle Expenses").children:
        m = re.match(r"^(\w+) \((Free|[\d,]+ (?:CP|SP|GP) per Day)\)$", node.title)
        if not m:
            out.problems.append(f"Lifestyle heading not recognised: {node.title!r}")
            continue
        cost = m.group(2).replace("per Day", "per day")
        out.items.append(
            _item(
                pack,
                f"Lifestyle ({m.group(1)})",
                "lifestyle",
                node.page,
                cost=parse_cost(cost),
                description=_md(node, dehyph),
            )  # fmt: skip
        )
    food = take_table(chapter, "Food, Drink, and Lodging", dehyph)
    hirelings = take_table(chapter, "Hirelings", dehyph)
    spellcasting = take_table(chapter, "Spellcasting Services", dehyph)
    if not (food and hirelings and spellcasting):
        out.problems.append("Service tables not found")
        return
    for group, item, cost in _side_by_side(food):
        name = f"{group.replace(' per Day', '')} ({item})" if group else item
        category = "lodging" if group.startswith("Inn") else "food"
        out.items.append(_item(pack, name, category, food.page, cost=parse_cost(cost)))
    for service, cost in hirelings.rows:
        out.items.append(
            _item(pack, service.capitalize(), "service", hirelings.page, cost=parse_cost(cost))
        )
    for level, availability, cost in spellcasting.rows:
        label = "Cantrip" if level == "Cantrip" else f"Level {level} Spell"
        out.items.append(
            _item(
                pack,
                f"Spellcasting Service ({label})",
                "service",
                spellcasting.page,
                cost=parse_cost(cost),
                service={"availability": availability},
            )  # fmt: skip
        )


def check_coins(chapter: Node, dehyph: Dehyphenator, out: Parsed) -> None:
    """The copper values used for prices must match the SRD's Coin Values table."""
    table = take_table(chapter, "Coin Values", dehyph)
    if table is None:
        out.problems.append("Coin Values table not found")
        return
    for coin, value_in_gp in table.rows:
        m = re.search(r"\((CP|SP|EP|GP|PP)\)", coin)
        value = _number(value_in_gp)
        if not m or value is None or COPPER[m.group(1)] != round(value * 100):
            out.problems.append(f"Coin value mismatch: {coin} = {value_in_gp} GP")


def parse_equipment(chapter: Node, dehyph: Dehyphenator, pack: str) -> Parsed:
    out = Parsed()
    check_coins(chapter, dehyph, out)
    parse_weapons(chapter, dehyph, pack, out)
    parse_armor(chapter, dehyph, pack, out)
    parse_tools(chapter, dehyph, pack, out)
    parse_gear(chapter, dehyph, pack, out)
    parse_mounts_and_vehicles(chapter, dehyph, pack, out)
    parse_services(chapter, dehyph, pack, out)

    # Every property and mastery a weapon uses must be defined in the chapter.
    defined = {(p["type"], p["name"]) for p in out.properties}
    for item in out.items:
        if weapon := item.get("weapon"):
            for prop in weapon["properties"]:
                if ("property", prop["name"]) not in defined:
                    out.problems.append(f"{item['name']}: property {prop['name']!r} is not defined")
            if ("mastery", weapon["mastery"]) not in defined:
                out.problems.append(f"{item['name']}: mastery {weapon['mastery']!r} is not defined")
        if "cp" not in item.get("cost", {"cp": 0}) and item["cost"]["text"] != "Varies":
            out.problems.append(f"{item['name']}: cost not structured: {item['cost']['text']!r}")
        if "weight" in item and "lb" not in item["weight"] and item["weight"]["text"] != "Varies":
            out.problems.append(
                f"{item['name']}: weight not structured: {item['weight']['text']!r}"
            )
    keys = [i["key"] for i in out.items]
    for key in {k for k in keys if keys.count(k) > 1}:
        out.problems.append(f"Duplicate item key {key}")
    return out

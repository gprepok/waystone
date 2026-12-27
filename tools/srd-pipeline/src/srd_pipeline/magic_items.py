"""Magic items ("Magic Items A–Z").

Each entry: a 12 pt heading, an italic line such as
    "Weapon (Any Ammunition), Uncommon (+1), Rare (+2), or Very Rare (+3)"
    "Wondrous Item, Rare (Requires Attunement by a Wizard)"
then the description (with tables). A few items contain a creature's stat block (14.77 pt title);
those headings outrank item headings in the outline, so the item list is flattened here.
"""

import re
from dataclasses import dataclass, field
from typing import Any

from .blocks import to_blocks
from .equipment import split_outside_parens
from .monsters import parse_stat_block
from .outline import Node
from .spells import slug
from .text import Dehyphenator

STAT_BLOCK_SIZE = 14.77


@dataclass
class Parsed:
    items: list[dict[str, Any]] = field(default_factory=list)
    problems: list[str] = field(default_factory=list)


def flatten(az: Node) -> list[tuple[Node, list[Node]]]:
    """(item node, stat block nodes inside it), in document order."""
    out: list[tuple[Node, list[Node]]] = []

    def visit(nodes: list[Node]) -> None:
        for node in nodes:
            if abs(node.size - STAT_BLOCK_SIZE) < 0.1:
                out[-1][1].append(node)  # a creature described by the previous item
            else:
                out.append((node, []))
            visit(node.children)  # items that ended up nested under a stat block

    visit(az.children)
    return out


def parse_meta(
    text: str, categories: set[str], rarities: set[str]
) -> tuple[dict[str, Any], list[str]]:
    problems: list[str] = []
    m = re.match(
        r"^(Armor|Potion|Ring|Rod|Scroll|Staff|Wand|Weapon|Wondrous Item)(?: \((.+?)\))?, (.+)$",
        text,
    )
    if not m:
        return {}, [f"category line not recognised: {text!r}"]
    category, subtype, rest = m.groups()
    if category not in categories:
        problems.append(f"category {category!r} is not one of the Magic Item Categories")
    out: dict[str, Any] = {"category": category}
    if subtype:
        out["subtype"] = subtype
    attune = re.search(r"\s*\(Requires Attunement(?: by (.+?))?\)", rest)
    out["attunement"] = {
        "required": bool(attune),
        **({"by": attune.group(1)} if attune and attune.group(1) else {}),
    }
    if attune:
        rest = rest[: attune.start()] + rest[attune.end() :]
    out["rarityText"] = rest.strip()
    entries = []
    # "Rare (Silver or Brass), Very Rare (Bronze), or Legendary (Iron)": split outside brackets.
    parts = [re.sub(r"^or ", "", p) for p in split_outside_parens(rest.strip())]
    if len(parts) == 1 and " or " in parts[0] and "(" not in parts[0]:
        parts = parts[0].split(" or ")
    for part in parts:
        r = re.match(
            r"^(Common|Uncommon|Rare|Very Rare|Legendary|Artifact|Rarity Varies)(?: \((.+)\))?$",
            part,
        )
        if not r:
            problems.append(f"rarity not recognised: {part!r}")
            continue
        rarity = "Varies" if r.group(1) == "Rarity Varies" else r.group(1)
        if rarity != "Varies" and rarity not in rarities:
            problems.append(f"rarity {rarity!r} is not in the Magic Item Rarities and Values table")
        entries.append({"rarity": rarity, **({"variant": r.group(2)} if r.group(2) else {})})
    out["rarities"] = entries
    return out, problems


def _meta_lines(body: list) -> tuple[str, list]:
    i = 0
    # The category line is entirely italic; a description may *start* with the italic item name.
    while i < len(body) and all(
        sp.italic and not sp.bold and sp.family == "Cambria"
        for sp in body[i].spans
        if sp.text.strip()
    ):
        i += 1
    return " ".join(ln.text for ln in body[:i]), body[i:]


def parse_magic_items(
    az: Node,
    categories: set[str],
    rarities: set[str],
    base_items: set[str],
    dehyph: Dehyphenator,
    pack: str,
    errata: list[str],
) -> Parsed:
    out = Parsed()
    for node, block_nodes in flatten(az):
        name = node.title
        meta_text, rest = _meta_lines(node.body)
        meta, problems = parse_meta(meta_text, categories, rarities)
        out.problems += [f"{name} (p{node.page}): {p}" for p in problems]
        # A specific base item ("Weapon (Longsword)") must exist in the Equipment chapter.
        subtype = meta.get("subtype", "")
        if (
            subtype
            and not subtype.startswith("Any")
            and "," not in subtype
            and " or " not in subtype
        ) and subtype not in base_items:
            out.problems.append(f"{name}: base item {subtype!r} is not in the equipment list")
        blocks = to_blocks(rest, dehyph)
        if blocks.raw_blocks:
            out.problems.append(f"{name} (p{node.page}): unrecognised lines in the description")
        item: dict[str, Any] = {
            "kind": "dnd5e.magic-item",
            "schemaVersion": 1,
            "key": f"{pack}:magic-item:{slug(name)}",
            "name": name,
            "metaText": meta_text,
            **meta,
            "description": "\n\n".join(blocks.blocks),
        }
        if block_nodes:
            stat_blocks = []
            for block_node in block_nodes:
                block, block_problems = parse_stat_block(
                    block_node, name, dehyph, pack, errata, summoned=True
                )
                out.problems += block_problems
                stat_blocks.append(block)
            item["statBlocks"] = stat_blocks
        item["source"] = {"pack": pack, "page": node.page}
        out.items.append(item)
    keys = [i["key"] for i in out.items]
    for key in {k for k in keys if keys.count(k) > 1}:
        out.problems.append(f"Duplicate magic item key {key}")
    return out

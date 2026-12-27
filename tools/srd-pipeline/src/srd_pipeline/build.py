"""Build the SRD 5.2 content pack: verify source → parse → cross-check → validate → write."""

import hashlib
import json
import re
import urllib.request
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

from .classes import check_class, parse_class, take_table
from .equipment import parse_equipment
from .glossary import check_glossary, parse_glossary
from .layout import extract_lines, table_of_contents
from .magic_items import parse_magic_items
from .monsters import Rules, cr_value, dice_average, parse_monsters, parse_stat_block
from .origins import parse_backgrounds, parse_feats, parse_species
from .outline import Node, build_outline
from .reference import references
from .sections import find_section, lines_between
from .spell_lists import ListedSpell, parse_spell_list
from .spells import parse_spells, slug
from .text import Dehyphenator
from .toolbox import find_table, parse_toolbox

REPO = Path(__file__).resolve().parents[4]
SCHEMAS = REPO / "packages" / "schema" / "schemas"
CLASSES = ["Bard", "Cleric", "Druid", "Paladin", "Ranger", "Sorcerer", "Warlock", "Wizard"]
CLASS_NAMES = ["Barbarian", "Bard", "Cleric", "Druid", "Fighter", "Monk", "Paladin", "Ranger",
               "Rogue", "Sorcerer", "Warlock", "Wizard"]  # fmt: skip


@dataclass
class Report:
    problems: list[str] = field(default_factory=list)  # block release (and fail --check)
    notes: list[str] = field(default_factory=list)  # known limitations
    errata: list[str] = field(default_factory=list)  # issues in the source PDF itself
    stats: dict[str, Any] = field(default_factory=dict)


def ensure_source(pack_dir: Path, source: dict[str, Any]) -> Path:
    """Download the official PDF if needed and refuse anything whose hash doesn't match."""
    pdf = pack_dir / source["file"]
    if not pdf.is_file():
        pdf.parent.mkdir(parents=True, exist_ok=True)
        print(f"Downloading {source['url']}")
        with urllib.request.urlopen(source["url"], timeout=120) as res:  # noqa: S310 (fixed URL)
            pdf.write_bytes(res.read())
    digest = hashlib.sha256(pdf.read_bytes()).hexdigest()
    if digest != source["sha256"]:
        raise SystemExit(
            f"{pdf} does not match the expected SHA-256.\n  expected {source['sha256']}\n"
            f"  actual   {digest}\nRefusing to build from an unverified source."
        )
    return pdf


def _validator(schema_file: str) -> Draft202012Validator:
    schemas = [json.loads(f.read_text("utf-8")) for f in SCHEMAS.glob("*.schema.json")]
    registry = Registry().with_resources((s["$id"], Resource.from_contents(s)) for s in schemas)
    schema = json.loads((SCHEMAS / schema_file).read_text("utf-8"))
    return Draft202012Validator(schema, registry=registry)


DAMAGE_TEXT_RE = re.compile(r"\b(\d+) \(((\d+)d(\d+)(?: [+−-] \d+)?)\)")

LEVEL_LIST_RE = re.compile(r"levels?\s+(?:\d+\s*\([^)]*\),?\s*(?:and\s+|or\s+)?)*$")


def _strings(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, dict):
        return [s for v in value.values() for s in _strings(v)]
    if isinstance(value, list):
        return [s for v in value for s in _strings(v)]
    return []


def check_printed_damage(content: dict[str, list[dict[str, Any]]]) -> list[tuple[str, str]]:
    """Every printed "11 (2d10)" / "12 (2d6 + 5)" anywhere in the pack has the right average."""
    out = []
    for items in content.values():
        for item in items:
            for text in _strings({k: v for k, v in item.items() if k != "source"}):
                for m in DAMAGE_TEXT_RE.finditer(text):
                    # "when you reach levels 5 (2d10), 11 (3d10)…": levels, not averages
                    if LEVEL_LIST_RE.search(text[: m.start()]):
                        continue
                    expected = dice_average(m.group(2))
                    if expected is not None and expected != int(m.group(1)):
                        formula = m.group(2).replace(" ", "")
                        out.append(
                            (
                                f"{item['name']}:average-{m.group(1)}-{formula}",
                                f"“{m.group(0)}” should average {expected}",
                            )
                        )
    return out


def resolve_conflicts(
    seen: dict[str, list[str]], reviewed: dict[str, dict[str, str]], report: Report
) -> None:
    """Inconsistencies inside the PDF: reviewed ones (overrides/errata.json) are reported as
    source errata, with the printed value kept; new ones are problems; stale reviews too."""
    for key, messages in seen.items():
        name = key.split(":")[0]
        if key in reviewed:
            note = reviewed[key].get("note", "")
            report.errata.append(f"{name}: {'; '.join(messages)}. Decision: {note}")
        else:
            report.problems.append(f"{name}: {'; '.join(messages)} [errata key {key!r}]")
    for key in reviewed.keys() - seen.keys():
        report.problems.append(f"overrides/errata.json entry {key!r} no longer matches anything")


def cross_check_spells(
    spells: list[dict[str, Any]], listed: list[ListedSpell]
) -> dict[str, list[str]]:
    """Compare every spell description with the classes' spell-list tables."""
    seen: dict[str, list[str]] = defaultdict(list)

    def conflict(key: str, message: str) -> None:
        seen[key].append(message)

    by_name = {s["name"]: s for s in spells}
    classes_from_lists: dict[str, set[str]] = defaultdict(set)
    for entry in listed:
        classes_from_lists[entry.name].add(entry.cls)
        spell = by_name.get(entry.name)
        where = f"{entry.cls} list p{entry.page}"
        if spell is None:
            conflict(f"{entry.name}:missing", f"{entry.name!r} ({where}) has no spell description")
            continue
        checks = [
            ("level", spell["level"], entry.level),
            ("school", spell["school"], entry.school),
            ("ritual", spell["castingTime"]["ritual"], entry.ritual),
            ("concentration", spell["duration"]["concentration"], entry.concentration),
        ]
        for what, described, in_list in checks:
            if described != in_list:
                conflict(
                    f"{entry.name}:{what}",
                    f"{what} is {described!r} in its description, {in_list!r} in the {where}",
                )
    for spell in spells:
        in_lists = classes_from_lists.get(spell["name"], set())
        if set(spell["classes"]) != in_lists:
            conflict(
                f"{spell['name']}:classes",
                f"classes are {sorted(spell['classes'])} in its description, "
                f"{sorted(in_lists)} in the class spell lists",
            )
    return seen


def monster_rules(lines: list, toc: list, dehyph: Dehyphenator) -> Rules:
    """XP, proficiency bonus and Hit Die tables from the "Monsters" chapter intro."""
    intro = build_outline(
        lines_between(lines, find_section(toc, "Monsters"), "Monsters", "Monsters A–Z", 26)
    )

    def pairs(title: str) -> list[tuple[str, str]]:
        table = take_table(intro, title, dehyph)
        if table is None:
            raise SystemExit(f"Table {title!r} not found")
        return [(r[0], r[1]) for r in table.rows] + [
            (r[2], r[3]) for r in table.rows if len(r) > 3 and r[2]
        ]

    return Rules(
        xp_by_cr=dict(pairs("Experience Points by Challenge Rating")),
        pb_by_cr={cr: int(pb) for cr, pb in pairs("Proficiency Bonus by Challenge Rating")},
        hit_die_by_size={size: int(die[1:]) for size, die in pairs("Hit Dice by Size")},
    )


def build_pack(pack_dir: Path) -> tuple[dict[str, str], Report]:
    """Returns {relative file path: content} for the pack, and the review report."""
    source = json.loads((pack_dir / "source.json").read_text("utf-8"))
    pack = source["pack"]
    overrides = {
        k: v
        for k, v in json.loads(
            (pack_dir / "overrides" / "hyphenation.json").read_text("utf-8")
        ).items()
        if not k.startswith("_")
    }
    pdf = ensure_source(pack_dir, source)
    report = Report()

    lines = extract_lines(pdf)
    toc = table_of_contents(pdf)
    dehyph = Dehyphenator.from_lines(lines, overrides)

    # Spells
    section = find_section(toc, "Spell Descriptions")
    spell_lines = lines_between(lines, section, "Spell Descriptions", "Rules Glossary")
    parsed = parse_spells(spell_lines, dehyph, pack)
    report.problems += parsed.problems
    report.notes += parsed.notes
    report.errata += parsed.errata
    spells = parsed.spells

    listed: list[ListedSpell] = []
    for cls in CLASSES:
        title = f"{cls} Spell List"
        sec = find_section(toc, title)
        nxt = next(t for i, (_, t, _) in enumerate(toc) if i > 0 and toc[i - 1][1] == title)
        listed += parse_spell_list(lines_between(lines, sec, title, nxt))
    errata_file = pack_dir / "overrides" / "errata.json"
    reviewed = {
        k: v for k, v in json.loads(errata_file.read_text("utf-8")).items() if not k.startswith("_")
    }
    conflicts = cross_check_spells(spells, listed)

    # Classes and subclasses
    classes: list[dict[str, Any]] = []
    subclasses: list[dict[str, Any]] = []
    class_chapter = build_outline(
        lines_between(lines, find_section(toc, "Classes"), "Classes", "Character Origins", 26)
    ).children[0]
    for node in class_chapter.children:
        result = parse_class(node, dehyph, pack)
        report.problems += result.problems
        for cls in result.classes:
            report.problems += check_class(cls, result.subclasses)
        classes += result.classes
        subclasses += result.subclasses
    if [c["name"] for c in classes] != CLASS_NAMES:
        report.problems.append(f"Classes found: {[c['name'] for c in classes]}")

    # Backgrounds, species, feats
    origins = build_outline(
        lines_between(
            lines, find_section(toc, "Character Origins"), "Character Origins", "Feats", 26
        )
    )
    feat_chapter = build_outline(
        lines_between(lines, find_section(toc, "Feats"), "Feats", "Equipment", 26)
    )
    backgrounds = parse_backgrounds(_find(origins, "Background Descriptions"), dehyph, pack)
    species = parse_species(_find(origins, "Species Descriptions"), dehyph, pack)
    feats = parse_feats(_find(feat_chapter, "Feat Descriptions"), dehyph, pack)
    equipment_chapter = build_outline(
        lines_between(lines, find_section(toc, "Equipment"), "Equipment", "Spells", 26)
    ).children[0]
    equipment = parse_equipment(equipment_chapter, dehyph, pack)

    # Monsters, checked against the chapter's own XP / PB / Hit Die tables
    rules = monster_rules(lines, toc, dehyph)
    az = build_outline(
        lines_between(lines, find_section(toc, "Monsters A–Z"), "Monsters A–Z", "Animals", 26)
    ).children[0]
    animals = build_outline(
        lines_between(lines, find_section(toc, "Animals"), "Animals", None, 26)
    ).children[0]
    monsters = parse_monsters(az, animals, rules, dehyph, pack)
    # Summoned creatures' stat blocks inside spells. Not arithmetic-checked: their values depend
    # on the caster ("equals your spell attack modifier").
    by_key = {s["key"]: s for s in spells}
    for spell_key, (title, page, block_lines) in parsed.stat_blocks.items():
        block, block_problems = parse_stat_block(
            Node(title, 14.77, page, body=block_lines), by_key[spell_key]["name"], dehyph, pack,
            monsters.errata, summoned=True,
        )  # fmt: skip
        report.problems += block_problems
        by_key[spell_key]["statBlocks"] = [block]
    report.problems += monsters.problems
    report.errata += monsters.errata
    for key, message in monsters.checks:
        conflicts[key].append(message)
    # Magic items: categories and rarities from the chapter's own rules, base items from Equipment
    magic_chapter = build_outline(
        lines_between(
            lines, find_section(toc, "Magic Items", level=2), "Magic Items", "Monsters", 26
        )
    ).children[0]
    categories = {
        c.title if c.title == "Armor" else c.title.removesuffix("s")
        for c in magic_chapter.child("Magic Item Categories").children
    }
    rarity_table = take_table(magic_chapter, "Magic Item Rarities and Values", dehyph)
    if rarity_table is None:
        raise SystemExit("Magic Item Rarities and Values table not found")
    rarities = {r[0] for r in rarity_table.rows} | {r[2] for r in rarity_table.rows if r[2]}
    magic_items = parse_magic_items(
        magic_chapter.child("Magic Items A–Z"), categories, rarities,
        {i["name"] for i in equipment.items}, dehyph, pack, monsters.errata,
    )  # fmt: skip
    report.problems += magic_items.problems

    # Rules Glossary (conditions included), checked against itself, the document's sections and
    # the creature types the monsters use
    glossary_chapter = build_outline(
        lines_between(
            lines, find_section(toc, "Rules Glossary"), "Rules Glossary", "Gameplay Toolbox", 26
        )
    ).children[0]
    glossary = parse_glossary(glossary_chapter, dehyph, pack)
    report.problems += glossary.problems
    report.problems += check_glossary(
        glossary,
        {title for _, title, _ in toc},
        {m["meta"]["type"] for m in monsters.monsters if "type" in m["meta"]},
    )
    # Gameplay Toolbox: reference sections, traps, poisons (as items) and DM tables
    toolbox_chapter = build_outline(
        lines_between(
            lines, find_section(toc, "Gameplay Toolbox"), "Gameplay Toolbox", "Magic Items", 26
        )
    ).children[0]
    toolbox = parse_toolbox(toolbox_chapter, dehyph, pack)
    report.problems += toolbox.problems
    equipment.items.extend(toolbox.poisons)

    # Rules chapters as reference text (structured parts are skipped: they're extracted above)
    def chapter(title: str, stop: str | None, level: int | None = None) -> Node:
        return build_outline(
            lines_between(lines, find_section(toc, title, level), title, stop, 26)
        ).children[0]

    legal = build_outline([ln for ln in lines if ln.page == 1])
    gear_and_lifestyles = {
        c.title for c in equipment_chapter.child("Adventuring Gear").children
    } | {c.title for c in equipment_chapter.child("Lifestyle Expenses").children}
    rule_refs = references(legal, dehyph, pack, sections=legal.children)
    rule_refs += references(chapter("Playing the Game", "Character Creation"), dehyph, pack)
    rule_refs += references(chapter("Character Creation", "Classes"), dehyph, pack)
    rule_refs += references(
        origins.children[0], dehyph, pack,
        skip=frozenset({"Background Descriptions", "Species Descriptions"}),
    )  # fmt: skip
    feat_categories = {"Origin Feats", "General Feats", "Fighting Style Feats", "Epic Boon Feats"}
    rule_refs += references(feat_chapter.children[0], dehyph, pack, skip=frozenset(feat_categories))
    rule_refs += references(
        chapter("Equipment", "Spells"), dehyph, pack,
        skip=frozenset({"Properties", "Mastery Properties", "Artisan’s Tools", "Other Tools"})
        | gear_and_lifestyles,
    )  # fmt: skip
    rule_refs += references(
        chapter("Spells", "Rules Glossary", 2), dehyph, pack,
        skip=frozenset(s["name"] for s in spells),
    )  # fmt: skip
    rule_refs += references(
        chapter("Magic Items", "Monsters", 2), dehyph, pack, skip=frozenset({"Magic Items A–Z"})
    )
    rule_refs += references(chapter("Monsters", "Monsters A–Z"), dehyph, pack)
    all_references = rule_refs + toolbox.references

    # Multiclass spell slots: a table for the builder, and it must equal a full caster's slots
    # (the Wizard's level table) at every level.
    title = "Multiclass Spellcaster: Spell Slots per Spell Level"
    multiclass = find_table(chapter("Character Creation", "Classes"), title, dehyph)
    if multiclass is None:
        report.problems.append(f"Table {title!r} not found")
    else:
        toolbox.tables.append(
            {
                "kind": "dnd5e.table",
                "schemaVersion": 1,
                "key": f"{pack}:table:{slug(title)}",
                "name": title,
                "columns": [{"name": c} for c in multiclass.columns],
                "rows": multiclass.rows,
                "source": {"pack": pack, "page": multiclass.page},
            }
        )
        wizard = next(c for c in classes if c["name"] == "Wizard")["featuresTable"]
        slot_cols = [
            k
            for k, c in enumerate(wizard["columns"])
            if c.get("group") == "Spell Slots per Spell Level"
        ]
        for row, wizard_row in zip(multiclass.rows, wizard["rows"], strict=False):
            if row[1:] != [wizard_row[k] for k in slot_cols]:
                report.problems.append(
                    f"{title}: level {row[0]} slots {row[1:]} differ from the Wizard's"
                )

    # The attribution we ship must be exactly the statement the Legal Information page requires.
    legal_text = re.sub(r"\s+", " ", rule_refs[0]["description"])
    if re.sub(r"\s+", " ", source["attribution"]) not in legal_text:
        report.problems.append("source.json attribution differs from the SRD's required statement")

    content_for_check = {
        "spells": spells, "monsters": monsters.monsters, "magic-items": magic_items.items,
        "traps": toolbox.traps, "equipment": equipment.items, "rules": glossary.rules,
        "classes": classes, "subclasses": subclasses, "species": species.items,
        "references": all_references,
    }  # fmt: skip
    for key, message in check_printed_damage(content_for_check):
        conflicts[key].append(message)
    resolve_conflicts(conflicts, reviewed, report)
    for parsed_part in (backgrounds, species, feats, equipment):
        report.problems += parsed_part.problems
    cross_check_origins(backgrounds.items, feats.items, classes, spells, report)

    content = {
        "spells": spells,
        "classes": classes,
        "subclasses": subclasses,
        "species": species.items,
        "backgrounds": backgrounds.items,
        "feats": feats.items,
        "equipment": equipment.items,
        "weapon-properties": equipment.properties,
        "monsters": monsters.monsters,
        "magic-items": magic_items.items,
        "rules": glossary.rules,
        "traps": toolbox.traps,
        "tables": toolbox.tables,
        "references": all_references,
    }
    schemas = {
        "spells": "dnd5e.spell",
        "classes": "dnd5e.class",
        "subclasses": "dnd5e.subclass",
        "species": "dnd5e.species",
        "backgrounds": "dnd5e.background",
        "feats": "dnd5e.feat",
        "equipment": "dnd5e.item",
        "weapon-properties": "dnd5e.weapon-property",
        "monsters": "dnd5e.monster",
        "magic-items": "dnd5e.magic-item",
        "rules": "dnd5e.rule",
        "traps": "dnd5e.trap",
        "tables": "dnd5e.table",
        "references": "dnd5e.reference",
    }
    for name, items in content.items():
        validator = _validator(f"{schemas[name]}.schema.json")
        for item in items:
            for err in validator.iter_errors(item):
                path = "/".join(str(p) for p in err.absolute_path)
                report.problems.append(f"{item['name']}: schema: /{path} {err.message}")

    if dehyph.unresolved:
        report.problems.append(
            "Unreviewed line-end hyphens (add to overrides/hyphenation.json): "
            + ", ".join(sorted(dehyph.unresolved))
        )

    report.stats = {
        **{name: len(items) for name, items in content.items()},
        "spellsByLevel": {str(lv): sum(s["level"] == lv for s in spells) for lv in range(10)},
        "classListEntries": len(listed),
        "classFeatures": sum(len(c["features"]) for c in classes),
        "subclassFeatures": sum(len(s["features"]) for s in subclasses),
        "equipmentByCategory": dict(
            sorted(Counter(i["category"] for i in equipment.items).items())
        ),
        "monstersByCR": dict(
            sorted(
                Counter(m["challenge"].get("rating", "?") for m in monsters.monsters).items(),
                key=lambda kv: cr_value(kv[0]) if kv[0] != "?" else -1,
            )
        ),
        "magicItemsByRarity": dict(
            Counter(
                r["rarity"] for i in magic_items.items for r in i.get("rarities", [])
            ).most_common()
        ),
        "rulesByTag": dict(
            Counter(t for r in glossary.rules for t in r.get("tags", ["(none)"])).most_common()
        ),
        "featsByCategory": {
            cat: sum(f["category"] == cat for f in feats.items)
            for cat in ("Origin", "General", "Fighting Style", "Epic Boon")
        },
    }

    manifest = {
        "kind": "pack",
        "schemaVersion": 1,
        "id": pack,
        "name": source["title"],
        "system": source["system"],
        "source": {k: source[k] for k in ("title", "version", "publisher", "url", "sha256")},
        "license": source["license"],
        "licenseUrl": source["licenseUrl"],
        "attribution": source["attribution"],
        "generatedBy": "tools/srd-pipeline",
        "abbreviations": glossary.abbreviations,
        "contents": {
            name: {"file": f"{name}.json", "kind": schemas[name], "count": len(items)}
            for name, items in content.items()
        },
    }
    files = {"pack.json": _dump(manifest), "REVIEW.md": render_report(report, source)}
    files.update({f"{name}.json": _dump(items) for name, items in content.items()})
    return files, report


def _find(root: Node, title: str) -> Node:
    return next(n for n in root.walk() if n.title == title)


def cross_check_origins(backgrounds, feats, classes, spells, report: Report) -> None:
    """Backgrounds must grant existing Origin feats; spell classes must be real classes."""
    by_name = {f["name"]: f for f in feats}
    for bg in backgrounds:
        feat = by_name.get(bg["feat"]["name"])
        if feat is None:
            report.problems.append(
                f"Background {bg['name']}: feat {bg['feat']['name']!r} not found"
            )
        elif feat["category"] != "Origin":
            report.problems.append(f"Background {bg['name']}: {feat['name']} is not an Origin feat")
        else:
            bg["feat"]["key"] = feat["key"]
    class_names = {c["name"] for c in classes}
    for spell in spells:
        for cls in spell["classes"]:
            if cls not in class_names:
                report.problems.append(f"{spell['name']}: unknown class {cls!r}")


def _dump(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def render_report(report: Report, source: dict[str, Any]) -> str:
    def section(title: str, items: list[str], empty: str) -> str:
        body = "\n".join(f"- {i}" for i in items) if items else f"_{empty}_"
        return f"## {title} ({len(items)})\n\n{body}\n"

    stats = "\n".join(f"| {k} | {v} |" for k, v in report.stats.items())
    return (
        f"# {source['title']}: build review\n\n"
        "Generated by `tools/srd-pipeline`. Do not edit; fix the pipeline or the overrides.\n\n"
        f"Source: {source['url']}  \nSHA-256: `{source['sha256']}`\n\n"
        f"| Metric | Value |\n| --- | --- |\n{stats}\n\n"
        + section("Problems (must be empty)", report.problems, "None.")
        + "\n"
        + section("Errata in the source PDF", report.errata, "None found.")
        + "\n"
        + section("Known limitations", report.notes, "None.")
    )


def write_or_check(pack_dir: Path, check: bool) -> int:
    files, report = build_pack(pack_dir)
    stale = []
    for rel, content in files.items():
        path = pack_dir / rel
        current = path.read_text("utf-8") if path.is_file() else None
        if current == content:
            continue
        if check:
            stale.append(rel)
        else:
            path.write_bytes(content.encode("utf-8"))
    print(json.dumps(report.stats, indent=2))
    counts = {k: len(getattr(report, k)) for k in ("problems", "errata", "notes")}
    print(", ".join(f"{k}: {v}" for k, v in counts.items()))
    for p in report.problems[:50]:
        print("  PROBLEM", p)
    if check and stale:
        print(f"Committed pack is out of date: {', '.join(stale)}. Run: srd-pipeline build")
    return 1 if report.problems or (check and stale) else 0

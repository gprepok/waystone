import json

from srd_pipeline.blocks import formula_or_grid, to_blocks
from srd_pipeline.build import REPO
from srd_pipeline.layout import Line, Span
from srd_pipeline.outline import Node
from srd_pipeline.reference import references
from srd_pipeline.text import Dehyphenator

PACK = REPO / "content" / "srd-5.2"


def line(y, *runs, x=63.0, size=10.0, column=0):
    spans, cx = [], x
    for text, font in runs:
        spans.append(Span(text, font, size, cx, cx + len(text) * 4))
        cx += len(text) * 4 + 30
    return Line(1, column, x, y, spans)


def d() -> Dehyphenator:
    return Dehyphenator.from_lines([])


def test_formulas_and_term_grids():
    formula = [
        line(
            10,
            ("Passive Perception", "GillSans-SemiBold"),
            (" = 10 + Wisdom (Perception)", "GillSans"),
        ),
        line(23, ("check modifier", "GillSans"), x=96),
    ]
    assert (
        formula_or_grid(formula, d())
        == "**Passive Perception** = 10 + Wisdom (Perception) check modifier"
    )
    grid = [
        line(10, ("Blindsight", "GillSans"), ("Tremorsense", "GillSans")),
        line(23, ("Darkvision", "GillSans"), ("Truesight", "GillSans")),
    ]
    assert formula_or_grid(grid, d()) == "- Blindsight\n- Darkvision\n- Tremorsense\n- Truesight"


def test_sidebar_with_a_labelled_list():
    title = Line(1, 1, 322, 0, [Span("Running a Monster", "GillSans-Bold-SC700", 11, 322, 400)])
    box = [
        Line(1, 1, 322, 10, [Span("Follow these rules:", "GillSans", 9.0, 322, 400)]),
        Line(
            1,
            1,
            322,
            20,
            [
                Span("Special Abilities.", "ScalaSansOffc-Bold", 10, 322, 380),
                Span(" Use it early in the", "ScalaSansOffc", 10, 380, 450),
            ],
        ),  # fmt: skip
        Line(1, 1, 330, 30, [Span("fight.", "ScalaSansOffc", 10, 330, 360)]),
    ]
    assert to_blocks([title, *box], d()).blocks == [
        "> **Running a Monster**\n>\n> Follow these rules:\n>\n> **Special Abilities.** Use it early in the fight."
    ]


def test_references_skip_extracted_content_and_stat_blocks():
    chapter = Node("Spells", 26, 1)
    casting = Node("Casting Spells", 18, 1, body=[line(5, ("Rules text.", "Cambria"))])
    casting.children = [Node("Range", 14, 1, body=[line(6, ("Range text.", "Cambria"))])]
    descriptions = Node(
        "Spell Descriptions", 18, 2, children=[Node("Fireball", 12, 2), Node("Steed", 14.77, 3)]
    )
    chapter.children = [casting, descriptions]
    refs = references(chapter, d(), "p", skip=frozenset({"Fireball"}))
    assert [(r["key"], r["description"]) for r in refs] == [
        ("p:reference:spells--casting-spells", "Rules text.\n\n## Range\n\nRange text.")
    ]


def test_rules_chapters_and_the_attribution():
    refs = {
        (r["chapter"], r["name"]): r
        for r in json.loads((PACK / "references.json").read_text("utf-8"))
    }
    assert len(refs) == 53
    for section in ("D20 Tests", "Combat", "Damage and Healing", "Exploration"):
        assert ("Playing the Game", section) in refs
    assert ("Character Creation", "Multiclassing") in refs and ("Spells", "Casting Spells") in refs
    assert (
        "**Passive Perception** = 10 + Wisdom (Perception) check modifier"
        in refs[("Character Creation", "Create Your Character")]["description"]
    )
    assert "Fireball" not in refs[("Spells", "Casting Spells")]["description"].split("\n")[0]
    legal = (
        refs[("", "Legal Information")]["description"]
        if ("", "Legal Information") in refs
        else next(r["description"] for k, r in refs.items() if k[1] == "Legal Information")
    )
    assert "" not in refs[("Character Creation", "Create Your Character")]["description"]
    slots = next(
        t
        for t in json.loads((PACK / "tables.json").read_text("utf-8"))
        if t["name"].startswith("Multiclass Spellcaster")
    )
    assert slots["rows"][19] == ["20", "4", "3", "3", "3", "3", "2", "2", "1", "1"]
    attribution = json.loads((PACK / "pack.json").read_text("utf-8"))["attribution"]
    assert attribution in " ".join(legal.split())

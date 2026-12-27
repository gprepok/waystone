"""Unit tests on synthetic lines, so they run without the SRD PDF."""

import pytest

from srd_pipeline.blocks import to_blocks
from srd_pipeline.layout import Line, Span
from srd_pipeline.spell_lists import parse_spell_list
from srd_pipeline.spells import (
    parse_casting_time,
    parse_components,
    parse_duration,
    parse_range,
    parse_spells,
    slug,
)
from srd_pipeline.text import Dehyphenator, join_lines

BODY, ITALIC, BOLD_ITALIC, BOLD = "Cambria", "Cambria-Italic", "Cambria-BoldItalic", "Cambria-Bold"
LABEL, SANS = "GillSans-SemiBold", "GillSans"


def line(*runs: tuple[str, str], x: float = 63.0, y: float = 0.0, page: int = 1, size=10.0) -> Line:
    spans, cx = [], x
    for text, font in runs:
        spans.append(Span(text, font, size, cx))
        cx += len(text) * 5
    return Line(page, 0 if x < 297 else 1, x, y, spans)


def dehyph(*corpus: str, overrides=None) -> Dehyphenator:
    return Dehyphenator.from_lines([line((t, BODY)) for t in corpus], overrides)


# --- dehyphenation -----------------------------------------------------------------------------


def test_typesetting_hyphens_are_removed():
    d = dehyph("the creature is here")
    assert join_lines([line(("a willing crea-", BODY)), line(("ture.", BODY))], d) == (
        "a willing creature."
    )


def test_real_hyphens_attested_elsewhere_are_kept():
    d = dehyph("a 20-foot-radius Sphere", "non-magical")
    assert join_lines([line(("a non-", BODY)), line(("magical item", BODY))], d) == (
        "a non-magical item"
    )


def test_numbers_and_capitals_keep_the_hyphen():
    d = dehyph()
    assert join_lines([line(("a 100-", BODY)), line(("foot line", BODY))], d) == "a 100-foot line"
    assert join_lines([line(("a Half-", BODY)), line(("Orc", BODY))], d) == "a Half-Orc"


def test_unresolved_hyphens_are_reported_and_overrides_win():
    d = dehyph()
    join_lines([line(("trom-", BODY)), line(("bone", BODY))], d)
    assert d.unresolved == {"trom-bone"}
    d2 = dehyph(overrides={"long-dead": "keep"})
    assert join_lines([line(("long-", BODY)), line(("dead", BODY))], d2) == "long-dead"
    assert not d2.unresolved


def test_italic_words_rejoin_across_lines():
    d = dehyph("thunder")
    lines = [
        line(("such as ", BODY), ("Thunder-", ITALIC)),
        line(("wave", ITALIC), (", cover", BODY)),
    ]
    assert join_lines(lines, d) == "such as *Thunderwave*, cover"


# --- paragraphs, lists, tables ---------------------------------------------------------------


def test_first_line_indent_starts_paragraphs():
    blocks = to_blocks(
        [
            line(("First paragraph line one", BODY)),
            line(("continues here.", BODY)),
            line(("Second paragraph.", BODY), x=71),
        ],
        dehyph(),
    ).blocks
    assert blocks == ["First paragraph line one continues here.", "Second paragraph."]


def test_hanging_labels_and_bullets():
    blocks = to_blocks(
        [
            line(("Choose one:", BODY)),
            line(("Object Creation.", BOLD), (" You create an", BODY)),
            line(("object.", BODY), x=71),
            line(("• A bullet that", BODY)),
            line(("wraps.", BODY), x=75),
            line(("A normal paragraph.", BODY), x=71),
        ],
        dehyph(),
    ).blocks
    assert blocks == [
        "Choose one:",
        "**Object Creation.** You create an object.",
        "- A bullet that wraps.",
        "A normal paragraph.",
    ]


def test_bold_text_that_is_not_a_label_does_not_break_paragraphs():
    blocks = to_blocks(
        [
            line(("It uses the ", BODY), ("Otherworldly", BOLD)),
            line(("Steed", BOLD), (" stat block.", BODY)),
        ],
        dehyph(),
    ).blocks
    assert blocks == ["It uses the **Otherworldly Steed** stat block."]


def test_tables_become_markdown():
    rows = [
        line(("Omens", LABEL), size=10.5),
        Line(1, 0, 67, 0, [Span("Omen", LABEL, 9.25, 67), Span("Result", LABEL, 9.25, 140)]),
        Line(1, 0, 67, 0, [Span("Weal", SANS, 9.5, 67), Span("Good", SANS, 9.5, 140)]),
        Line(1, 0, 67, 0, [Span("Woe", SANS, 9.5, 67), Span("Bad", SANS, 9.5, 140)]),
    ]
    assert to_blocks(rows, dehyph()).blocks == [
        "**Omens**\n\n| Omen | Result |\n| --- | --- |\n| Weal | Good |\n| Woe | Bad |"
    ]


# --- structured spell fields ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Action", {"unit": "action", "ritual": False}),
        ("1 minute or Ritual", {"unit": "minute", "amount": 1, "ritual": True}),
        ("Bonus Action", {"unit": "bonus-action"}),
        (
            "Reaction, which you take when you are hit",
            {"unit": "reaction", "trigger": "when you are hit"},
        ),
        ("8 hours", {"unit": "hour", "amount": 8}),
    ],
)
def test_casting_time(text, expected):
    assert expected.items() <= parse_casting_time(text).items()


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Self", {"kind": "self"}),
        ("Self (15-foot Cone)", {"kind": "self", "area": "15-foot Cone"}),
        ("Touch", {"kind": "touch"}),
        ("1,000 feet", {"kind": "distance", "feet": 1000}),
        ("1 mile", {"kind": "distance", "miles": 1}),
        ("Sight", {"kind": "sight"}),
        ("Special", {"kind": "special"}),
    ],
)
def test_range(text, expected):
    assert expected.items() <= parse_range(text).items()


def test_components():
    c = parse_components("V, S, M (a diamond worth 1,000+ GP, which the spell consumes)")
    assert c["verbal"] and c["somatic"]
    assert c["materialCostGp"] == 1000 and c["materialConsumed"] is True
    assert parse_components("V")["material"] is None


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Instantaneous", {"unit": "instantaneous", "concentration": False}),
        ("Concentration, up to 1 minute", {"unit": "minute", "amount": 1, "concentration": True}),
        ("Concentration up to 10 minutes", {"unit": "minute", "concentration": True}),
        ("Up to 8 hours", {"unit": "hour", "amount": 8, "upTo": True}),
        ("Until dispelled or triggered", {"unit": "until-dispelled", "orTriggered": True}),
    ],
)
def test_duration(text, expected):
    assert expected.items() <= parse_duration(text).items()


def test_slug():
    assert slug("Tasha’s Hideous Laughter") == "tashas-hideous-laughter"
    assert slug("Protection from Evil and Good") == "protection-from-evil-and-good"


# --- whole spells and spell lists ----------------------------------------------------------------


def spell_lines(
    name: str, level_line: str, *props: tuple[str, str], body: str = "It works."
) -> list[Line]:
    out = [line((name, LABEL), size=12.0), line((level_line, ITALIC))]
    out += [line((label + " ", LABEL), (value, SANS), size=9.5) for label, value in props]
    out.append(line((body, BODY)))
    return out


PROPS = (
    ("Casting Time:", "Action"),
    ("Range:", "Touch"),
    ("Components:", "V, S"),
    ("Duration:", "1 hour"),
)


def test_parse_spells_with_wrapped_level_line_and_upgrade():
    lines = [
        line(("Aid", LABEL), size=12.0),
        line(("Level 2 Abjuration (Bard, Cleric,", ITALIC)),
        line(("Paladin)", ITALIC)),
        *[line((lab + " ", LABEL), (val, SANS), size=9.5) for lab, val in PROPS],
        line(("Your spell bolsters your allies.", BODY)),
        line(("Using a Higher-Level Spell Slot.", BOLD_ITALIC), (" More HP.", BODY), x=71),
        *spell_lines("Light", "Evocation Cantrip (Bard, Cleric)", *PROPS),
    ]
    result = parse_spells(lines, dehyph(), "srd-5.2")
    aid, light = result.spells
    assert (aid["name"], aid["level"], aid["school"]) == ("Aid", 2, "Abjuration")
    assert aid["classes"] == ["Bard", "Cleric", "Paladin"]
    assert aid["description"] == "Your spell bolsters your allies."
    assert aid["higherLevels"] == "More HP."
    assert (light["key"], light["level"]) == ("srd-5.2:spell:light", 0)
    assert not result.problems


def test_component_label_typo_is_accepted_and_reported():
    props = list(PROPS)
    props[2] = ("Component:", "V")
    result = parse_spells(
        spell_lines("Guidance", "Divination Cantrip (Cleric)", *props), dehyph(), "p"
    )
    assert result.spells[0]["components"]["verbal"] is True
    assert result.errata and "Component:" in result.errata[0]


def _list_header(x: float) -> Line:
    names = [("Spell", 0), ("School", 120), ("Special", 190)]
    return Line(1, 0, x, 0, [Span(n, LABEL, 9.25, x + dx) for n, dx in names])


def _list_row(name: str, school: str, special: str, x: float = 67) -> Line:
    cells = [(name, 0), (school, 120), (special, 200)]
    return Line(1, 0, x, 0, [Span(t, "GillSans-Italic", 9.5, x + dx) for t, dx in cells])


def test_spell_list_tables():
    header, row = _list_header, _list_row
    lines = [
        line(("Cantrips (Level 0 Bard Spells)", LABEL), size=10.5),
        header(67),
        row("Light", "Evocation", "—"),
        line(("Level 1 Bard Spells", LABEL), size=10.5),
        header(67),
        row("Detect Magic", "Divination", "C, R"),
    ]
    light, detect = parse_spell_list(lines)
    assert (light.cls, light.level, light.name, light.concentration) == ("Bard", 0, "Light", False)
    assert (detect.level, detect.concentration, detect.ritual) == (1, True, True)

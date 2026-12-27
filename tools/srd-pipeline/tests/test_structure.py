"""Unit tests for tables, outlines, floating boxes and full-width table merging (no PDF needed)."""

from srd_pipeline.blocks import to_blocks
from srd_pipeline.layout import Line, Span, _merge_full_width_tables
from srd_pipeline.origins import labelled, split_list
from srd_pipeline.outline import build_outline
from srd_pipeline.tables import read_table
from srd_pipeline.text import Dehyphenator

HEAD, CELL, LABEL, BODY = "GillSans-SemiBold", "GillSans", "GillSans-SemiBold", "Cambria"


def row(y: float, *cells: tuple[str, float], font=CELL, size=9.5, column=0, page=1) -> Line:
    spans = [Span(t, font, size, x, x + len(t) * 4) for t, x in cells]  # ~4 pt per character
    return Line(page, column, spans[0].x, y, spans)


def body(text: str, x: float = 63.0, y: float = 0.0, column: int = 0) -> Line:
    return Line(1, column, x, y, [Span(text, BODY, 10.0, x, x + len(text) * 5)])


def d() -> Dehyphenator:
    return Dehyphenator.from_lines([])


def test_two_row_headers_and_spanning_groups():
    lines = [
        row(1, ("——Spell Slots——", 380), font=HEAD, size=9.25),
        row(2, ("Proficiency", 98), font=HEAD, size=9.25),
        row(
            3,
            ("Level", 68),
            ("Bonus", 98),
            ("Class Features", 153),
            ("1", 384),
            ("2", 402),
            font=HEAD,
            size=9.25,
        ),  # fmt: skip
        row(
            4, ("1", 76), ("+2", 117), ("Spellcasting, Ritual Adept,", 152), ("2", 384), ("—", 400)
        ),
        row(5, ("Arcane Recovery", 152)),
        row(6, ("10", 74), ("+4", 117), ("Signature Spells", 152), ("4", 384), ("3", 402)),
    ]
    t = read_table("Wizard Features", lines, d())
    assert t.columns == ["Level", "Proficiency Bonus", "Class Features", "1", "2"]
    assert t.groups == [None, None, None, "Spell Slots", "Spell Slots"]
    assert t.rows == [
        ["1", "+2", "Spellcasting, Ritual Adept, Arcane Recovery", "2", "—"],
        ["10", "+4", "Signature Spells", "4", "3"],
    ]


def test_long_left_aligned_cells_stay_in_their_column():
    lines = [
        row(1, ("Lineage", 67), ("Level 1", 118), ("Level 3", 360), font=HEAD, size=9.25),
        row(
            2,
            ("Drow", 67),
            ("You also know the ", 117),
            ("Dancing Lights", 192),
            ("Faerie Fire", 360),
        ),
        row(3, ("cantrip.", 246)),  # wraps far right, still in "Level 1"
    ]
    t = read_table(None, lines, d())
    assert t.rows == [["Drow", "You also know the Dancing Lights cantrip.", "Faerie Fire"]]


def test_runs_on_one_line_keep_their_own_spacing():
    lines = [
        row(1, ("Level", 67), ("Spells", 140), font=HEAD, size=9.25),
        row(2, ("3", 70), ("Blur", 140), (", ", 160), ("Fire Bolt", 170)),
    ]
    assert read_table(None, lines, d()).rows == [["3", "Blur, Fire Bolt"]]


def test_key_value_tables_with_wrapped_labels():
    lines = [
        row(1, ("Hit Point Die", 67), ("D12 per Barbarian level", 164), font=LABEL, size=9.25),
        row(2, ("Saving Throw", 67), ("Strength and Constitution", 164), font=LABEL, size=9.25),
        row(3, ("Proficiencies", 67), font=LABEL, size=9.25),
        row(4, ("Skill Proficiencies", 67), ("Choose 2: Ath-", 164), font=LABEL, size=9.25),
        row(5, ("letics, or Survival", 164)),
    ]
    t = read_table(None, lines, d(), key_value=True)
    assert t.rows[0] == ["Hit Point Die", "D12 per Barbarian level"]
    assert t.rows[2] == ["Proficiencies", ""]  # joined to the previous label by the class parser
    assert t.rows[3] == ["Skill Proficiencies", "Choose 2: Athletics, or Survival"]


def test_full_width_tables_are_merged_across_columns():
    lines = [
        row(10, ("Level", 71), ("Class Features", 170), font=HEAD, size=9.25),
        row(20, ("1", 80), ("Rage", 170)),
        row(30, ("2", 80), ("Danger Sense", 170)),
        body("Right column text above the table", x=313.5, y=5, column=1),
        row(10, ("Rages", 403), font=HEAD, size=9.25, column=1),
        row(20, ("2", 412), column=1),
        row(30, ("2", 412), column=1),
    ]
    merged = _merge_full_width_tables(lines)
    texts = [[s.text for s in ln.spans] for ln in merged]
    assert texts[:3] == [
        ["Level", "Class Features", "Rages"],
        ["1", "Rage", "2"],
        ["2", "Danger Sense", "2"],
    ]
    assert merged[3].text == "Right column text above the table"


def test_headings_nest_by_size_and_wrapped_headings_join():
    def heading(text, size, y):
        return Line(1, 0, 63, y, [Span(text, HEAD, size, 63, 200)])

    root = build_outline(
        [
            heading("Barbarian", 18, 10),
            body("Intro.", y=20),
            heading("Barbarian Subclass:", 14, 30),
            heading("Path of the Berserker", 14, 44),
            heading("Level 3: Frenzy", 12, 60),
            body("Frenzy text.", y=70),
        ]
    )
    barbarian = root.children[0]
    assert barbarian.title == "Barbarian" and barbarian.body[0].text == "Intro."
    sub = barbarian.children[0]
    assert sub.title == "Barbarian Subclass: Path of the Berserker"
    assert sub.children[0].title == "Level 3: Frenzy"


def test_boxes_interrupting_a_sentence_go_after_the_paragraph():
    lines = [
        body("A subclass grants features. For the rest", y=10),
        Line(1, 0, 70, 20, [Span("Expanding a Spellbook", "GillSans-Bold-SC700", 11, 70, 200)]),
        Line(1, 0, 70, 30, [Span("You can add spells.", CELL, 9.0, 70, 200)]),
        body("of your career, you gain features.", y=40),
    ]
    assert to_blocks(lines, d()).blocks == [
        "A subclass grants features. For the rest of your career, you gain features.",
        "> **Expanding a Spellbook**\n>\n> You can add spells.",
    ]


def test_labelled_entries_collect_following_blocks():
    intro, entries = labelled(
        ["Intro.", "***Breath Weapon.*** Exhale.", "| a |", "***Darkvision.*** See."]
    )
    assert intro == ["Intro."]
    assert entries == [
        {"name": "Breath Weapon", "description": "Exhale.\n\n| a |"},
        {"name": "Darkvision", "description": "See."},
    ]


def test_split_list():
    assert split_list("Insight and Religion") == ["Insight", "Religion"]
    assert split_list("Animal Handling, Athletics, or Survival") == [
        "Animal Handling",
        "Athletics",
        "Survival",
    ]

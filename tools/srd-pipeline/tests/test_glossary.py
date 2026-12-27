import json

from srd_pipeline.build import REPO
from srd_pipeline.glossary import Parsed, _grid_terms, check_glossary, parse_abbreviations
from srd_pipeline.layout import Line, Span

PACK = REPO / "content" / "srd-5.2"


def line(y: float, *runs: tuple[str, float, str]) -> Line:
    return Line(1, 0, runs[0][1], y, [Span(t, font, 10.0, x, x + 40) for t, x, font in runs])


def test_abbreviations_in_two_staggered_columns():
    b, r = "GillSans-SemiBold", "GillSans"
    lines = [
        line(10, ("AC", 67, b), ("Armor Class", 96, r), ("M", 183, b), ("Material", 212, r)),
        line(23, ("component", 212, r)),
        line(25, ("C", 67, b), ("Concentration", 96, r)),
    ]
    assert parse_abbreviations(lines) == [
        {"abbreviation": "AC", "meaning": "Armor Class"},
        {"abbreviation": "C", "meaning": "Concentration"},
        {"abbreviation": "M", "meaning": "Material component"},
    ]


def test_term_grids_read_down_each_column():
    r = "GillSans"
    lines = [
        line(10, ("Cone", 63, r), ("Cylinder", 141, r)),
        line(23, ("Cube", 63, r), ("Emanation", 141, r)),
    ]
    assert _grid_terms(lines) == ["Cone", "Cube", "Cylinder", "Emanation"]


def _rule(name, tags=(), **extra):
    return {"name": name, "tags": list(tags), **extra}


def test_glossary_checks():
    parsed = Parsed(
        rules=[
            _rule("Condition", lists=["Blinded", "Prone"]),
            _rule("Blinded", ["Condition"], seeAlso=["Prone", "Spells", "NPC", "Nowhere"]),
            _rule("Prone", ["Condition"]),
            _rule("Nonplayer Character"),
            _rule("Odd", ["Mystery"]),
        ],
        abbreviations=[{"abbreviation": "NPC", "meaning": "Nonplayer character"}],
        tags=["Condition", "Hazard"],
        grids={"Condition": ["Blinded", "Prone"]},
    )
    assert check_glossary(parsed, {"Spells"}, set()) == [
        "Glossary tag 'Hazard' has no entry of its own",
        "Blinded: “See also” target 'Nowhere' not found",
        "Odd: tag 'Mystery' is not one of the glossary's tags",
    ]


def test_known_rules_match_the_srd():
    rules = {r["name"]: r for r in json.loads((PACK / "rules.json").read_text("utf-8"))}
    assert len(rules) == 155
    conditions = sorted(n for n, r in rules.items() if "Condition" in r.get("tags", []))
    assert conditions == sorted(rules["Condition"]["lists"]) and len(conditions) == 15
    assert rules["Attack"]["tags"] == ["Action"]
    assert rules["Area of Effect"]["lists"] == [
        "Cone",
        "Cube",
        "Cylinder",
        "Emanation",
        "Line",
        "Sphere",
    ]
    assert rules["Monster"]["seeAlso"] == ["Creature", "NPC"]
    assert "- A slope of 20 degrees or more" in rules["Difficult Terrain"]["description"]
    abbreviations = {
        a["abbreviation"]: a["meaning"]
        for a in json.loads((PACK / "pack.json").read_text("utf-8"))["abbreviations"]
    }
    assert abbreviations["PB"] == "Proficiency Bonus" and abbreviations["V"] == "Verbal component"

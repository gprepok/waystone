import json

from srd_pipeline.build import REPO, check_printed_damage
from srd_pipeline.toolbox import check_xp_budget

PACK = REPO / "content" / "srd-5.2"


def load(name: str) -> dict[str, dict]:
    return {x["name"]: x for x in json.loads((PACK / f"{name}.json").read_text("utf-8"))}


def test_printed_damage_averages_are_checked_but_level_lists_are_not():
    content = {
        "x": [
            {"name": "Good", "description": "takes 12 (2d6 + 5) Fire damage and 11 (2d10) more"},
            {
                "name": "Levels",
                "description": "when you reach levels 5 (2d10), 11 (3d10), and 17 (4d10).",
            },
            {
                "name": "Bad",
                "description": "takes 57 (13d8) Piercing damage",
                "source": {"pack": "p", "page": 1},
            },
        ]
    }
    assert check_printed_damage(content) == [
        ("Bad:average-57-13d8", "“57 (13d8)” should average 58")
    ]


def test_xp_budget_check():
    rows = [[str(lv), str(50 * lv), str(75 * lv), str(100 * lv)] for lv in range(1, 21)]
    table = {"columns": [{"name": c} for c in ("Level", "Low", "Moderate", "High")], "rows": rows}
    assert check_xp_budget(table) == []
    rows[2] = ["3", "150", "100", "400"]
    assert check_xp_budget(table) and any("level 3" in p for p in check_xp_budget(table))


def test_known_toolbox_content_matches_the_srd():
    traps = load("traps")
    assert len(traps) == 8
    assert traps["Collapsing Roof"]["severities"] == [
        {"severity": "Deadly", "levels": {"min": 1, "max": 4}}
    ]
    assert traps["Collapsing Roof"]["trigger"] == "A creature crosses a trip wire"
    assert [s["severity"] for s in traps["Rolling Stone"]["severities"]] == ["Deadly", "Nuisance"]
    assert {p["name"] for p in traps["Spiked Pit"]["otherParts"]} == {"Escape"}
    assert ["Waterborne", "Special†", "6d6 × 10 feet"] in load("tables")["Travel Terrain"]["rows"]

    tables = load("tables")
    xp = tables["XP Budget per Character"]
    assert xp["rows"][0] == ["1", "50", "75", "100"] and xp["rows"][19] == [
        "20",
        "6,400",
        "13,200",
        "22,000",
    ]
    assert tables["Sample Fear DCs"]["rows"][0] == [
        "When the characters open a sarcophagus, a harmless yet terrifying apparition appears.",
        "10",
    ]

    poisons = {n: i for n, i in load("equipment").items() if i["category"] == "poison"}
    assert len(poisons) == 14
    assert poisons["Assassin’s Blood"]["poison"]["type"] == "Ingested"
    assert poisons["Assassin’s Blood"]["cost"]["cp"] == 15_000

    refs = {n: r for n, r in load("references").items() if r["chapter"] == "Gameplay Toolbox"}
    assert set(refs) == {
        "Travel Pace", "Creating a Background", "Curses and Magical Contagions", "Environmental Effects",
        "Fear and Mental Stress", "Poison", "Traps", "Combat Encounters",
    }  # fmt: skip
    assert "## Magical Contagions" in refs["Curses and Magical Contagions"]["description"]
    assert "### Cackle Fever" in refs["Curses and Magical Contagions"]["description"]
    assert "Collapsing Roof" not in refs["Traps"]["description"]  # extracted as its own entry

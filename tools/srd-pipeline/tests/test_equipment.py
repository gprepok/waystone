import json

import pytest

from srd_pipeline.build import REPO
from srd_pipeline.equipment import (
    _side_by_side,
    parse_armor_class,
    parse_cost,
    parse_weapon_property,
    parse_weight,
    split_outside_parens,
)
from srd_pipeline.tables import Table

PACK = REPO / "content" / "srd-5.2"


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("1 SP", {"cp": 10}),
        ("1,500 GP", {"cp": 150_000}),
        ("5 CP", {"cp": 5}),
        ("2 GP per day", {"cp": 200, "per": "day"}),
        ("Free", {"cp": 0}),
        ("Varies", {}),
    ],
)
def test_cost(text, expected):
    assert parse_cost(text) == {"text": text, **expected}


@pytest.mark.parametrize(
    ("text", "lb"),
    [
        ("2 lb.", 2),
        ("1/2 lb.", 0.5),
        ("1½ lb.", 1.5),
        ("58½ lb.", 58.5),
        ("—", 0),
        ("Varies", None),
    ],
)
def test_weight(text, lb):
    assert parse_weight(text).get("lb") == lb
    assert parse_weight("5 lb. (full)") == {"text": "5 lb. (full)", "lb": 5, "note": "full"}


def test_weapon_properties():
    assert split_outside_parens("Ammunition (Range 80/320; Bolt), Loading, Two-Handed") == [
        "Ammunition (Range 80/320; Bolt)",
        "Loading",
        "Two-Handed",
    ]
    assert parse_weapon_property("Ammunition (Range 80/320; Bolt)") == {
        "name": "Ammunition",
        "range": {"normal": 80, "long": 320},
        "ammunition": "Bolt",
    }
    assert parse_weapon_property("Versatile (1d8)") == {"name": "Versatile", "damage": "1d8"}
    assert parse_weapon_property("Two-Handed") == {"name": "Two-Handed"}


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("11 + Dex modifier", {"base": 11, "addDex": True}),
        ("15 + Dex modifier (max 2)", {"base": 15, "addDex": True, "maxDex": 2}),
        ("18", {"base": 18, "addDex": False}),
        ("+2", {"bonus": 2}),
    ],
)
def test_armor_class(text, expected):
    assert parse_armor_class(text) == {"text": text, **expected}


def test_side_by_side_lists_keep_groups_across_halves_and_parts():
    table = Table(
        None,
        ["Item", "Cost", "Item", "Cost"],
        [None] * 4,
        [
            ["Ale (mug)", "4 CP", "Comfortable", "8 SP"],
            ["Inn Stay per Day", "", "Meal", ""],
            ["Squalid", "7 CP", "Squalid", "1 CP"],
            ["Comfortable", "2 SP", "Wine (bottle)", ""],
            ["Wealthy", "3 SP", "Fine", "10 GP"],
        ],
        1,
        row_parts=[0, 0, 0, 1, 1],
    )
    assert _side_by_side(table) == [
        ("", "Ale (mug)", "4 CP"),
        ("Inn Stay per Day", "Squalid", "7 CP"),
        ("Inn Stay per Day", "Comfortable", "8 SP"),
        ("Meal", "Squalid", "1 CP"),
        ("Meal", "Comfortable", "2 SP"),
        ("Meal", "Wealthy", "3 SP"),
        ("Wine (bottle)", "Fine", "10 GP"),
    ]


def test_known_equipment_matches_the_srd():
    items = {i["name"]: i for i in json.loads((PACK / "equipment.json").read_text("utf-8"))}
    longbow = items["Longbow"]["weapon"]
    assert (longbow["category"], longbow["type"], longbow["mastery"]) == (
        "Martial",
        "Ranged",
        "Slow",
    )
    assert longbow["properties"][0] == {
        "name": "Ammunition",
        "range": {"normal": 150, "long": 600},
        "ammunition": "Arrow",
    }
    assert sum(i["category"] == "weapon" for i in items.values()) == 38
    assert sum(i["category"] == "armor" for i in items.values()) == 13
    plate = items["Plate Armor"]["armor"]
    assert (
        plate["category"] == "Heavy"
        and plate["strength"]["minimum"] == 15
        and plate["stealthDisadvantage"]
    )
    assert items["Shield"]["armor"]["armorClass"]["bonus"] == 2
    assert items["Thieves’ Tools"]["tool"]["ability"] == "Dexterity"
    assert items["Saddle, Riding"]["cost"]["cp"] == 1000
    assert items["Inn Stay (Comfortable)"]["cost"]["text"] == "8 SP"
    assert items["Meal (Comfortable)"]["cost"]["text"] == "2 SP"
    assert items["Spell Scroll (Level 1)"]["cost"]["cp"] == 5000

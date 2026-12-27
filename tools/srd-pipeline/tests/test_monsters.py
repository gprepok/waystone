import json

import pytest

from srd_pipeline.build import REPO
from srd_pipeline.monsters import (
    Rules,
    check_monster,
    dice_average,
    parse_cr,
    parse_entry,
    parse_hp,
    parse_meta,
    parse_speed,
)

PACK = REPO / "content" / "srd-5.2"
RULES = Rules(
    xp_by_cr={"0": "0 or 10", "1/4": "50", "3": "700", "12": "8,400"},
    pb_by_cr={"0–4": 2, "5–8": 3, "9–12": 4},
    hit_die_by_size={"Small": 6, "Medium": 8, "Large": 10},
)


def test_meta():
    assert parse_meta("Large Aberration, Lawful Evil") == {
        "text": "Large Aberration, Lawful Evil",
        "alignment": "Lawful Evil",
        "sizes": ["Large"],
        "type": "Aberration",
    }
    wizard = parse_meta("Medium or Small Humanoid (Wizard), Neutral")
    assert wizard["sizes"] == ["Medium", "Small"] and wizard["tags"] == ["Wizard"]
    swarm = parse_meta("Large Swarm of Tiny Beasts, Unaligned")
    assert (swarm["sizes"], swarm["type"], swarm["swarmOf"]) == (["Large"], "Beast", "Tiny")
    steed = parse_meta("Large Celestial, Fey, or Fiend, Neutral")
    assert steed["typeOptions"] == ["Celestial", "Fey", "Fiend"]
    assert parse_meta("Huge or Smaller Construct, Unaligned")["sizes"] == [
        "Tiny", "Small", "Medium", "Large", "Huge",
    ]  # fmt: skip


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("10 (XP 5,900, or 7,200 in lair; PB +4)", {"rating": "10", "xp": 5900, "xpInLair": 7200, "proficiencyBonus": 4}),
        ("1/4 (XP 50; PB +2)", {"rating": "1/4", "xp": 50, "proficiencyBonus": 2}),
        ("0 (XP 0 or 10; PB +2)", {"rating": "0", "xp": 0, "xpText": "0 or 10"}),
        ("3 (700 XP; PB +2)", {"rating": "3", "xp": 700}),  # printed the other way round
    ],
)  # fmt: skip
def test_challenge(text, expected):
    assert expected.items() <= parse_cr(text).items()


def test_hit_points_speed_and_dice():
    assert parse_hp("150 (20d10 + 40)") == {
        "text": "150 (20d10 + 40)",
        "average": 150,
        "dice": 20,
        "die": 10,
        "bonus": 40,
    }
    assert parse_hp("18 (4d8)")["bonus"] == 0
    assert parse_speed("10 ft., Swim 40 ft., Fly 60 ft. (hover)") == {
        "text": "10 ft., Swim 40 ft., Fly 60 ft. (hover)", "walk": 10, "swim": 40, "fly": 60, "hover": True,
    }  # fmt: skip
    assert dice_average("2d6 + 5") == 12
    assert dice_average("1d4 − 1") == 1


def test_attack_and_save_entries():
    tentacle = parse_entry(
        {
            "name": "Tentacle",
            "description": "*Melee Attack Roll:* +9, reach 15 ft. *Hit:* 12 (2d6 + 5) Bludgeoning damage.",
        },
        [],
        "Aboleth",
    )
    assert tentacle["attack"] == {
        "type": "melee",
        "bonus": 9,
        "reach": 15,
        "damage": {"average": 12, "formula": "2d6 + 5", "type": "Bludgeoning"},
    }
    breath = parse_entry(
        {
            "name": "Fire Breath (Recharge 5–6)",
            "description": "*Dexterity Saving Throw:* DC 21, each creature.",
        },
        [],
        "x",
    )
    assert breath["usage"] == "Recharge 5–6" and breath["save"] == {
        "ability": "Dexterity",
        "dc": 21,
    }


def test_typesetting_slips_are_tolerated_and_reported():
    errata: list[str] = []
    entry = parse_entry(
        {
            "name": "Claw",
            "description": "*Melee Attack Roll:* +13, reach 5 ft. Hit: 23 (4d6 + 9) Slashing damage.",
        },
        errata,
        "Monster",
    )
    assert entry["attack"]["damage"]["average"] == 23
    assert entry["description"].startswith(
        "*Melee Attack Roll:* +13, reach 5 ft. Hit:"
    )  # printed text kept
    assert errata == ["Monster, Claw: “Hit:” not italic"]


def _monster(**over):
    base = {
        "name": "Test",
        "meta": {"sizes": ["Medium"]},
        "abilities": {
            k: {"score": 10, "mod": 0, "save": 0}
            for k in ("str", "dex", "con", "int", "wis", "cha")
        },
        "challenge": {"rating": "1/4", "xpText": "50", "proficiencyBonus": 2},
        "hitPoints": {"text": "9 (2d8)", "average": 9, "dice": 2, "die": 8, "bonus": 0},
        "initiative": {"text": "+0 (10)", "bonus": 0, "score": 10},
        "senses": {"passivePerception": 10},
        "actions": [],
    }
    base.update(over)
    return base


def test_consistent_stat_block_passes_all_checks():
    assert check_monster(_monster(), RULES) == []


def test_arithmetic_checks_catch_inconsistencies():
    keys = {k for k, _ in check_monster(
        _monster(
            initiative={"text": "−2 (13)", "bonus": -2, "score": 13},
            challenge={"rating": "12", "xpText": "8,000", "proficiencyBonus": 4},
            senses={"passivePerception": 12},
            hitPoints={"text": "9 (2d10)", "average": 9, "dice": 2, "die": 10, "bonus": 0},
        ),
        RULES,
    )}  # fmt: skip
    assert keys == {
        "Test:initiative",
        "Test:initiative-bonus",
        "Test:xp",
        "Test:passive-perception",
        "Test:hp",
        "Test:hp-die",
    }


def test_known_monsters_match_the_srd():
    monsters = {m["name"]: m for m in json.loads((PACK / "monsters.json").read_text("utf-8"))}
    assert len(monsters) == 330
    dragon = monsters["Adult Red Dragon"]
    assert dragon["armorClass"]["value"] == 19
    assert dragon["hitPoints"] == {
        "text": "256 (19d12 + 133)",
        "average": 256,
        "dice": 19,
        "die": 12,
        "bonus": 133,
    }
    assert dragon["challenge"]["xpInLair"] == 20000
    assert dragon["legendaryActions"]["uses"] == 3 and dragon["legendaryActions"]["usesInLair"] == 4
    assert dragon["group"] == "Red Dragons"
    spells = {s["name"]: s for s in json.loads((PACK / "spells.json").read_text("utf-8"))}
    steed = spells["Find Steed"]["statBlocks"][0]
    assert steed["name"] == "Otherworldly Steed" and steed["meta"]["typeOptions"] == [
        "Celestial",
        "Fey",
        "Fiend",
    ]
    assert "MOD SAVE" not in spells["Find Steed"]["description"]

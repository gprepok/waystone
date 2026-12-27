"""Checks on the committed SRD 5.2 pack; a full rebuild runs when the PDF is present."""

import json
from pathlib import Path

import pytest

from srd_pipeline.build import REPO, build_pack

PACK = REPO / "content" / "srd-5.2"


def spells() -> dict[str, dict]:
    return {s["name"]: s for s in json.loads((PACK / "spells.json").read_text("utf-8"))}


def test_manifest_carries_license_and_attribution():
    manifest = json.loads((PACK / "pack.json").read_text("utf-8"))
    assert manifest["license"] == "CC-BY-4.0"
    assert "Wizards of the Coast" in manifest["attribution"]
    assert manifest["contents"]["spells"]["count"] == len(spells())


def test_known_spells_match_the_srd():
    s = spells()
    assert len(s) == 339
    fireball = s["Fireball"]
    assert (fireball["level"], fireball["school"], fireball["range"]["feet"]) == (
        3,
        "Evocation",
        150,
    )
    assert fireball["higherLevels"].startswith("The damage increases by 1d6")
    assert s["Fire Bolt"]["cantripUpgrade"].startswith("The damage increases by 1d10")
    assert s["Detect Magic"]["castingTime"]["ritual"] is True
    assert s["Detect Magic"]["duration"]["concentration"] is True
    assert s["Wish"]["description"].count("\n\n") >= 9  # its list of effects stays separate


def load(name: str) -> dict[str, dict]:
    return {x["name"]: x for x in json.loads((PACK / f"{name}.json").read_text("utf-8"))}


def test_content_counts():
    counts = {
        k: v["count"]
        for k, v in json.loads((PACK / "pack.json").read_text("utf-8"))["contents"].items()
    }
    assert counts == {
        "spells": 339, "classes": 12, "subclasses": 12, "species": 9, "backgrounds": 4, "feats": 17,
        "equipment": 247, "weapon-properties": 18, "monsters": 330, "magic-items": 258, "rules": 155, "traps": 8, "tables": 5, "references": 53,
    }  # fmt: skip


def test_known_class_values_match_the_srd():
    classes = load("classes")
    barbarian = classes["Barbarian"]
    assert barbarian["coreTraits"]["hitPointDie"]["die"] == 12
    assert barbarian["coreTraits"]["savingThrows"]["abilities"] == ["Strength", "Constitution"]
    assert barbarian["coreTraits"]["skillProficiencies"]["choose"] == 2
    assert barbarian["featuresTable"]["rows"][19] == ["20", "+6", "Primal Champion", "6", "+4", "4"]
    wizard = classes["Wizard"]["featuresTable"]
    assert wizard["rows"][19][3:] == ["5", "25", "4", "3", "3", "3", "3", "2", "2", "1", "1"]
    assert {c.get("group") for c in wizard["columns"][5:]} == {"Spell Slots per Spell Level"}
    assert classes["Bard"]["coreTraits"]["skillProficiencies"]["choose"] == 3
    assert len(classes["Warlock"]["optionLists"][0]["options"]) == 28
    assert classes["Monk"]["coreTraits"]["hitPointDie"]["die"] == 8


def test_known_origin_values_match_the_srd():
    acolyte = load("backgrounds")["Acolyte"]
    assert acolyte["feat"] == {
        "text": "Magic Initiate (Cleric) (see “Feats”)",
        "name": "Magic Initiate",
        "option": "Cleric",
        "key": "srd-5.2:feat:magic-initiate",
    }
    species = load("species")
    assert species["Goliath"]["speed"]["feet"] == 35
    assert species["Human"]["size"]["options"] == ["Small", "Medium"]
    elf = {t["name"]: t["description"] for t in species["Elf"]["traits"]}
    assert (
        "| Drow | The range of your Darkvision increases to 120 feet. You also know the"
        in elf["Elven Lineage"]
    )
    feats = load("feats")
    assert feats["Grappler"]["prerequisite"] == "Level 4+, Strength or Dexterity 13+"
    assert feats["Ability Score Improvement"]["repeatable"] is True


def test_review_report_has_no_problems():
    assert "## Problems (must be empty) (0)" in (PACK / "REVIEW.md").read_text("utf-8")


@pytest.mark.skipif(
    not (PACK / "source" / "SRD_CC_v5.2.1.pdf").is_file(), reason="SRD PDF not downloaded"
)
def test_rebuild_matches_committed_pack():
    files, report = build_pack(PACK)
    assert report.problems == []
    for rel, content in files.items():
        assert (PACK / rel).read_text("utf-8") == content, f"{rel} is stale; run srd-pipeline build"


def test_repo_root_is_correct():
    assert (REPO / "packages" / "schema" / "schemas").is_dir()
    assert Path(__file__).resolve().is_relative_to(REPO)

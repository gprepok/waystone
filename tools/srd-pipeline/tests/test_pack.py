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

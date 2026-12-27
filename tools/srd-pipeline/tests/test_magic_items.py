import json

from srd_pipeline.build import REPO
from srd_pipeline.magic_items import flatten, parse_meta
from srd_pipeline.outline import Node

PACK = REPO / "content" / "srd-5.2"
CATEGORIES = {
    "Armor",
    "Potion",
    "Ring",
    "Rod",
    "Scroll",
    "Staff",
    "Wand",
    "Weapon",
    "Wondrous Item",
}
RARITIES = {"Common", "Uncommon", "Rare", "Very Rare", "Legendary", "Artifact"}


def test_category_line_with_variants_and_attunement():
    meta, problems = parse_meta(
        "Weapon (Any Ammunition), Uncommon (+1), Rare (+2), or Very Rare (+3)", CATEGORIES, RARITIES
    )
    assert problems == []
    assert meta == {
        "category": "Weapon",
        "subtype": "Any Ammunition",
        "attunement": {"required": False},
        "rarityText": "Uncommon (+1), Rare (+2), or Very Rare (+3)",
        "rarities": [
            {"rarity": "Uncommon", "variant": "+1"},
            {"rarity": "Rare", "variant": "+2"},
            {"rarity": "Very Rare", "variant": "+3"},
        ],
    }
    staff, _ = parse_meta(
        "Staff, Legendary (Requires Attunement by a Sorcerer, Warlock, or Wizard)",
        CATEGORIES,
        RARITIES,
    )
    assert staff["attunement"] == {"required": True, "by": "a Sorcerer, Warlock, or Wizard"}
    assert staff["rarities"] == [{"rarity": "Legendary"}]


def test_or_inside_a_variant_does_not_split_it():
    meta, problems = parse_meta(
        "Wondrous Item, Rare (Silver or Brass), Very Rare (Bronze), or Legendary (Iron)",
        CATEGORIES,
        RARITIES,
    )
    assert problems == []
    assert [r["variant"] for r in meta["rarities"]] == ["Silver or Brass", "Bronze", "Iron"]


def test_unknown_categories_and_rarities_are_reported():
    _, problems = parse_meta("Trinket, Mythic", CATEGORIES, RARITIES)
    assert problems


def test_items_nested_under_a_stat_block_are_flattened():
    az = Node("Magic Items A–Z", 18, 1)
    figurine = Node("Figurine of Wondrous Power", 12, 1)
    fly = Node("Giant Fly", 14.77, 2, children=[Node("Gauntlets of Ogre Power", 12, 2)])
    az.children = [figurine, fly]
    assert [(item.title, [b.title for b in blocks]) for item, blocks in flatten(az)] == [
        ("Figurine of Wondrous Power", ["Giant Fly"]),
        ("Gauntlets of Ogre Power", []),
    ]


def test_known_magic_items_match_the_srd():
    items = {i["name"]: i for i in json.loads((PACK / "magic-items.json").read_text("utf-8"))}
    assert len(items) == 258
    assert items["Amulet of Health"]["rarities"] == [{"rarity": "Rare"}]
    assert items["Amulet of Health"]["attunement"]["required"] is True
    assert items["Dragon Scale Mail"]["subtype"] == "Scale Mail"
    assert items["Dragon Scale Mail"]["description"].startswith("*Dragon Scale Mail* is made of")
    assert [b["name"] for b in items["Figurine of Wondrous Power"]["statBlocks"]] == ["Giant Fly"]
    assert "Gauntlets of Ogre Power" in items
    assert "\\*Stat blocks for these creatures" in items["Deck of Illusions"]["description"]

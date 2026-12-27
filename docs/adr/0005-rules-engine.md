# ADR 0005 — Characters store choices; the rules engine calculates the sheet

- **Status:** Accepted
- **Date:** 2026-12-27

## Context
A D&D character sheet is mostly arithmetic on a few choices: ability scores, species, background, classes and levels, feats and equipment. If saved files held the calculated numbers, every rules fix or content correction would leave stale values in users' libraries, and the files would contradict themselves the moment a choice changed. The sheet must recalculate within one frame of an edit (PLANNING.md §8.2) and explain where each number comes from.

## Decision
- **A character document (`kind: "character"`) stores the build and the play state, never derived numbers.** `build` (`dnd5e.character-build.schema.json`) holds the choices; `state` holds what changes in play (current and temporary Hit Points, spent Hit Dice and spell slots, conditions, exhaustion). Content is referenced by pack key (`srd-5.2:class:wizard`); skills and abilities by stable ids (`sleight-of-hand`, `dex`), so the UI can translate them.
- **`packages/system-dnd5e-2024`** is a pure TypeScript package: `deriveSheet(build, rules)` returns the sheet, and `createCalculator(rules)` memoises it per build object. It runs in the browser, so editing never waits for the server.
- **The content is the source of truth wherever it is data:** proficiency bonus and spell slots come from each class's own table (checked against the engine for every class at every level), saving throws and Hit Point Dice from the core traits, armor formulas and weapon damage from the equipment entries, multiclass slots from the Multiclass Spellcaster table. Weapon and armor training are read from the class texts, the starting class's in full, the multiclassing subset for the others.
- **Rules knowledge that isn't data lives in one small table** (`constants.ts`): each skill's ability; which classes cast spells, their ability and progression (full, half rounded up, pact); Unarmored Defense; and the feats and species traits that change numbers (Alert, Defense, Archery, Dwarven Toughness).
- **Every number is a `Value` with parts** (`{ source, amount }`), e.g. AC 19 = Chain Mail 16 + Shield 2 + Defense 1. Sources are typed references (an ability, an item key, a feat key...), never text, so the sheet can explain itself in any language.
- **Rule problems are reported, not refused.** `sheet.issues` lists broken choices (background increases that don't fit, the wrong number of class skills, untrained armor, unknown content) with a JSON Pointer into the build, so the builder can point at the field and an imported character still opens.

## Modelled so far
Ability scores (base, background, feats; capped at 20, Epic Boons at 30), saving throws (starting class), skills with proficiency and expertise, passive Perception, Initiative (Alert), Hit Points (fixed or rolled, max at first level, Con per level, at least 1 per level, Dwarven Toughness), Hit Dice, speed and size, Armor Class (armor with Dex caps, shields, Unarmored Defense for Barbarian and Monk, Defense), weapon attacks (Finesse, ranged, proficiency incl. Monk/Rogue limits, Versatile, Archery, weapon mastery when chosen), Unarmed Strike, spellcasting (DC, attack, cantrips and prepared spells from the class table), spell slots (single class, multiclass, Pact Magic), proficiencies and the feature list by level. Added 2026-12-27 (#14): class resources read from every class table (Rages, Rage Damage, Sneak Attack, Martial Arts, Focus Points, Bardic Die, Channel Divinity, Wild Shape, Sorcery Points...); Monk Martial Arts (Dexterity and the Martial Arts die for Unarmed Strikes and Monk weapons) and Unarmored Movement, both only without armor or a Shield; Bard Jack of All Trades (skills only, not Initiative, as the 2024 text says); Cleric Thaumaturge and Druid Magician (extra cantrip, Wisdom on two Intelligence skills, minimum +1); Draconic Resilience (HP and unarmored AC).

## Not yet
Bonuses that only apply in some situations (Rage Damage while raging, Sneak Attack when its conditions are met) are shown as class resources, not added to every attack, so the attack line stays true. Not yet: magic item bonuses, conditions and exhaustion penalties, encumbrance, and validation of spell choices against class lists. Each is added with a hand-worked test when the builder or sheet needs it. Tracked as #14 (class feature effects), #15 (magic items, attunement, conditions, encumbrance) and #16 (spell validation, Wizard spellbook).

## Consequences
- Fixing a rule or the content fixes every character at once; nothing is migrated.
- Tests use hand-worked characters, calculated from the SRD by hand, plus a sweep of every class at every level against its own table.
- Another system (or the 2014 rules) is another package with the same shape; the character document names its system in `system`.

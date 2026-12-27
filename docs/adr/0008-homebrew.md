# ADR 0008 — Homebrew is library content in the packs' own format

- **Status:** Accepted
- **Date:** 2026-12-27

## Context
DMs add their own rules content: a species from another book, a house-rule ancestry, later spells, items and monsters. PLANNING.md §6.1 says homebrew should work exactly like the SRD pack, and §6.2 puts it in the library (`packs/`), so it syncs with everything else. Species come first (decision 2026-12-27): library-wide, with a few rules the engine understands, and DM-only until shared.

## Decision
- **One homebrew pack per library**, `packs/homebrew/`, shared by every world in it. Each entry is its own document (ADR 0002), e.g. `packs/homebrew/species/moonkin.json`, in the same format as the SRD pack's entries (`dnd5e.species`), with `source.pack: "homebrew"` and keys like `homebrew:species:moonkin`.
- **Entries are ordinary library documents.** The server validates them against their schema like any document; saves merge field by field, conflicts, live updates and the Trash all work as for worlds and NPCs. The server's read-only pack API stays for the shipped packs.
- **Keys are stable and unique across packs.** The key's last part comes from the name when the entry is created and never changes with renames. If another pack already uses it (a homebrew "Elf" next to the SRD's `elf`), it becomes `elf-homebrew`, so compendium addresses and lookups never collide.
- **The app merges homebrew in once** (`HomebrewProvider`): the compendium, its search, the command palette, the character builder and the rules engine see one list, with homebrew marked "Homebrew". Rules are rebuilt when homebrew changes, so an edit shows on open character sheets at once.
- **Rules are data.** A homebrew species may carry `rules`: skill proficiencies to choose (`skills`), an Origin feat (`originFeat`), named choices such as a lineage (`choices`) and extra Hit Points per level (`hitPointsPerLevel`). Its size, speed and creature type are already data, and traits are text shown on the sheet. The engine reads `rules` first; the SRD's own species keep the engine's table, looked up by full key, so a homebrew species of the same name is never mistaken for an SRD one.
- **DM-only by default.** Entries have `visibility` (`dm` when created). Publishing the player view (ADR 0006) copies shared entries to the player view's `packs/homebrew/`, where players see them in the compendium and on their characters.
- **Spells, equipment and creatures** (2026-12-27) follow the same pattern in `packs/homebrew/spells|equipment|monsters/`. Their editors ask for numbers and choices and write both the structured fields and the printed text the SRD would show ("Concentration, up to 1 minute", "30 (4d10 + 8)", "Ammunition (Range 80/320; Bolt), Loading"); a test checks the text functions against every SRD entry. Homebrew spells reach the classes they list, homebrew weapons and armor the character sheet, and homebrew creatures the NPC tools.
- **Magic items** (2026-12-27) live in `packs/homebrew/magic-items/`. Like species, they carry their sheet effects as `rules` (a weapon's or armor's `bonus`, `armorClass`, `unarmoredArmorClass`, `saves`, `spellAttack`, `setScore`); the engine reads them first and keeps its own table for the SRD's items, matched by full key.
- **Feats and backgrounds** (2026-12-27) live in `packs/homebrew/feats|backgrounds/`. A feat's `rules` give skill choices and the sheet effects the engine knows for the SRD's feats (Initiative, AC while armored, ranged attacks) plus Hit Points per level; `featChoices` tells the builder what a feat asks for, for SRD and homebrew feats alike. Backgrounds are plain data already (abilities, feat key, skills, tool, equipment), so they need no `rules`.
- **Classes and subclasses** (2026-12-27) live in `packs/homebrew/classes|subclasses/`. The engine reads a class's numbers from its level table and feature names, so the class editor generates the table (Level, Proficiency Bonus, Class Features, the class's own columns, then the spell columns copied from the SRD class it casts like) and the standard features ("<Class> Subclass", Ability Score Improvement, Epic Boon, Spellcasting or Pact Magic). What isn't in the table is in the class's `rules`: `spellcasting` (ability and full, half or pact progression), `unarmoredDefense`, `spellbook`. A class's compendium page lists its subclasses from every pack.

## Consequences
- Every content kind the builder uses can now be homebrew; further kinds follow the same pattern: a folder under `packs/homebrew/`, the kind's schema, an editor, and a merge in the provider.
- Several homebrew packs (e.g. one per source book, or one shared between libraries) can come later; the key already names the pack.
- A character whose homebrew species is deleted shows it as unknown content (a sheet issue) until it is restored from the Trash.
- More rules (resistances, Darkvision, innate spells) are added as fields of `rules` when the sheet can use them.

# Changelog

What changed in each release of Waystone. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) (see `docs/RELEASING.md` for what
counts as which).

## [Unreleased]

The first release is being prepared. It will include:

### Added

- **Libraries on your own disk**: one folder per library, one file per document, safe to keep in
  OneDrive or a similar folder. Saves are atomic and never overwrite changes you haven't seen;
  copies a sync tool made when two devices edited at once are listed for you to choose from.
- **Worlds and campaigns**, with places (in a hierarchy), NPCs and creatures, factions, lore and
  quests (objectives, possible rewards); `@mentions` link any of them, and each lists what
  mentions it. A place's page shows its lore, and new lore can be started from there. Pictures for places, NPCs and maps.
- **The SRD 5.2.1 compendium** (D&D 2024 rules): spells, classes and subclasses, species,
  backgrounds, feats, equipment, magic items, monsters, the rules glossary and the gameplay
  toolbox, searchable from anywhere (Ctrl+K).
- **Characters**: a 2024 character builder, a sheet with every number derived from the rules,
  levelling up (including multiclassing), and hit points, conditions and rests in play.
- **Experience points**, for campaigns that choose them over milestones: Wrap-up shares the
  session's XP between those who played and awards it once; the sheet shows progress to the next
  level, story awards and corrections, and where the XP came from.
- **Homebrew**: your own species, classes and subclasses, backgrounds, feats, spells, equipment,
  magic items and creatures, written the way the SRD writes them and used by the builder and sheet.
- **Running sessions**: Prepare (last time's recap and loose threads, the plan), Play (the scene,
  quests, time and weather, encounters, a combat tracker with initiative, damage and death saves,
  dice in the open or in secret, rolls made at the table, an action bar on the keyboard) and
  Wrap-up (XP, loot, recap), all kept in the session's log.
- **A party stash** on each campaign: coins and items the party owns together, each perhaps
  carried by someone (which counts on their sheet) or by the cart; loot goes in from wrap-up, and
  comes out given, split between chosen characters, spent or sold, at any time, with a history.
- **Encounters**: built from SRD, homebrew and NPC creatures, rated against the party; or with
  no fight at all (a trap, a chest, a bribe), resolved in Play, with XP for resolving them. Loot
  found in play is saved as an encounter too, so wrap-up shares out everything the party got.
- **Maps**: upload or draw them, pin places, NPCs, factions, encounters and quests on them or outline
  their areas (a district, a faction's territory) with a note, label them,
  set a scale to measure distances and travel time, and nest them (a region's map holds its
  cities', a city's its buildings'); the party's position on the map in Play.
- **Drawing building interiors and dungeons**: rooms (square, round, octagonal, hexagonal) with
  floors and shared walls, straight, curved and cave walls, doors and windows that sit in their
  walls, furniture and dungeon features; select to move, turn, resize or duplicate; secret doors
  and traps kept from players. The drawing tools fold into groups, with search and a compact rail.
- **A player view** for your players: published into a separate folder, holding only what you
  share (no DM notes, stat blocks or secret entries), with a printable players' map.
- **Backups**: a library in an older format is backed up on this computer before it is upgraded,
  and any backup can be restored from Settings (restoring backs up the library as it is first).
- **Deleting is undoable**: deleted items go to the library's trash until you empty it.
- Windows installer; English, with every text ready for translation.

### Security

- The local server only answers requests addressed to this computer, and only accepts changes
  from Waystone's own pages.

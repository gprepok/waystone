# Waystone — Planning Document

> Status: **Draft v0.1** · Created 2026-12-26 · License: AGPL-3.0
> Living document — update it as decisions are made. Decisions are logged in §12.

---

## 1. Vision

**Waystone is the go-to tool for D&D DMs who want to keep their worlds and campaigns organised on their own device.**

It is a local-first, offline, open-source world and campaign manager. Everything lives in plain files on the DM's machine (or a synced folder such as OneDrive). It is fast, rules-aware (it does the maths), and visually striking.

It starts with D&D 5e (2024 rules), but the core is system-agnostic so other systems (2014 5e, Pathfinder, etc.) can be added as plug-ins.

### Why another tool? (vs. Kanka, World Anvil, LegendKeeper)
- **Your data, your disk.** No account, no subscription, no server, no lock-in. Human-readable files.
- **Rules-aware, not just a wiki.** Character building, derived stats, progression, combat — the tool understands the game, not just text pages.
- **Fast.** Local means instant. Performance is a feature, not an afterthought.
- **Beautiful.** A "flashy", polished, custom UI — the tool should feel like part of the game.

---

## 2. Guiding principles

1. **Local-first & offline.** The app must work fully without internet. No telemetry.
2. **Plain, portable data.** JSON files in a documented folder layout. Versioned schemas with migrations. A user must always be able to read/back up/move their data without the app.
3. **System-agnostic core, system plug-ins.** The core knows about worlds, campaigns, entities, links, visibility. Game rules live in a system module (first: `dnd5e-2024`).
4. **Performance budget is a requirement** (see §8).
5. **DM owns visibility.** Every piece of content is DM-only unless the DM makes it player-visible.
6. **i18n from day one.** No hard-coded UI strings, ever.
7. **License-clean content.** Only ship open-licensed rules content (SRD under CC-BY-4.0). Everything else is homebrew/user-entered.
8. **Record events, compute later.** Rolls, combat outcomes, level-ups are stored as an event log from the start so that statistics can be built later without retrofitting.
9. **User data is sacred.** No app install, update, downgrade or bug may lose, corrupt or silently overwrite a user's data (see §6.5). When in doubt, open read-only and ask.

---

## 3. Scope

### 3.1 MVP (Phase 1) — in scope
- Create/open a **Library** (a folder) containing **Worlds**; create **Campaigns** in a world.
- Campaign details: name, world/setting, system & rules version, description, level range, tone/themes, players, start date (+ in-world date, free text for now).
- **Players** (real people) and their **Player Characters**.
- **Full step-by-step character builder** for D&D 2024 (SRD 5.2 content), level 1 → initial level chosen by DM.
- **Character sheet** (our own design) with all derived values auto-calculated.
- **NPCs and monsters** with a lighter "stat block" sheet; extensible later (e.g. backstory for unique NPCs).
- **SRD 5.2 compendium** bundled: classes, species, backgrounds, feats, spells, equipment, monsters, conditions, rules glossary — searchable.
- **Global search** across campaign content and compendium.
- **DM-only vs player-visible** flag on entities (and on fields/sections where useful).
- **Player view (read-only)** via a published player folder (see §6.4).
- UI in English, fully translatable (i18n framework in place, at least one test locale to prove it).
- Installable as a single executable/installer on **Windows, macOS, Linux**.

### 3.2 Out of scope for MVP (planned later, see roadmap §10)
- LAN hosting / live multi-user sessions.
- Player editing.
- Levelling up / progression (Phase 2).
- Homebrew editors (Phase 2).
- Combat tracker, dice, encounter builder (Phase 3).
- Wiki pages, maps, relationship map, timelines (Phase 4).
- Statistics (Phase 5).
- SRD 5.1 (2014) system module (Phase 2+; the design must support it from day one).

---

## 4. Rules content & licensing

| Source | License | Use |
|---|---|---|
| **SRD 5.2.1** (D&D 2024 rules) by Wizards of the Coast | CC-BY-4.0 | Bundled. First supported ruleset. Official German, Spanish, French and Italian editions also exist. |
| **SRD 5.1** (D&D 2014 rules) by Wizards of the Coast | CC-BY-4.0 | Bundled later as a second system module. |
| Official WotC character sheet PDF | Not open | **Not used.** We design our own sheets. |
| PHB/DMG/MM content outside the SRD | Proprietary | **Not shipped.** Users can enter it themselves as homebrew. |

- Required attribution (in the app's About screen, the README and the content pack manifest), exactly as the SRD's Legal Information page gives it:
  *"This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode."*
- The SRD's Legal Information page asks for **exactly** the attribution statement and **no other attribution to Wizards**; a statement that the work is "compatible with fifth edition" or "5E compatible" is allowed. Waystone uses the exact statement (checked by the pipeline) and "Waystone is compatible with fifth edition." No WotC trademarks or logos in branding.
- **Content as data packs:** rules content is shipped as versioned JSON **content packs** (`srd-5.2`, later `srd-5.1`). User homebrew is also a content pack, so homebrew and SRD content work identically.
- **Content source:** the **official SRD 5.2.1 PDF is the single source of truth** (community datasets may differ from it and are not used). `tools/srd-pipeline` builds the pack reproducibly from the hash-pinned PDF. It cross-checks it against the PDF's own tables, records the source page per entry, and keeps reviewed decisions and source errata in override files (ADR 0004, `content/srd-5.2/REVIEW.md`).

---

## 5. Architecture

### 5.1 Overview

```mermaid
flowchart LR
  subgraph Installer["Single installer (per OS)"]
    subgraph Server["Python local server (FastAPI)"]
      API[REST API + static file host]
      FS[Storage service<br/>read/write JSON files]
      W[File watcher<br/>external/OneDrive changes]
      IDX[Index cache builder]
    end
    UI[React SPA<br/>built assets]
  end
  Browser[User's browser<br/>http://127.0.0.1:port] <--> API
  API --> UI
  FS <--> Disk[(Library folder<br/>local or OneDrive)]
  W --> Disk
```

- On launch, the executable starts a local server bound to **127.0.0.1** only, on a free port, and opens the default browser.
- The **React app does the heavy lifting** (rules engine, calculations, search). The **Python server is thin**: file I/O, watching, schema validation, migrations, packaging content packs, and serving the UI.
- A small **tray icon / console** to show the app is running and to quit.

### 5.2 Why this split
- Rules engine and calculations in TypeScript in the browser → instant feedback, no round trips.
- Keeping the backend thin and behind a **storage adapter interface** in the frontend means we can later:
  - wrap the app in **Tauri or Electron** for a native window (with the Python server as a "sidecar" process, or by replacing it with a native/Node adapter), and
  - add a **LAN host mode** (the same server, bound to the network with auth).
- *Answer to "can Electron bundle it later?"* — Yes. Both Electron and Tauri can ship and launch a bundled Python executable as a sidecar. Tauri gives a much smaller installer; Electron is more familiar. Decide in Phase 5; nothing in the MVP blocks either.

### 5.3 Tech stack

**Frontend**
- TypeScript, React, Vite
- Routing: TanStack Router · Server state/cache: TanStack Query · Client state: Zustand
- UI: **Radix UI primitives + Tailwind CSS** (shadcn/ui as a starting point we own and customise) — chosen over Mantine because we want a strongly custom, "flashy" visual identity
- Animation: CSS + Web Animations, plus a small canvas "moments" engine in `packages/ui`. No animation library for now: smaller bundle, enough for current effects. Revisit Motion for complex layout animations. Respects `prefers-reduced-motion`.
- Lists/tables: TanStack Virtual (virtualisation) · Search: MiniSearch in a Web Worker
- Forms/validation: React Hook Form + Ajv (compiled JSON Schema validators, see ADR 0003)
- i18n: i18next + react-i18next, ICU message format, `Intl` for numbers/dates
- Tests: Vitest + Testing Library; Playwright for end-to-end

**Backend**
- Python 3.12+, FastAPI, Uvicorn, Pydantic v2 (API bodies), `watchfiles`, `jsonschema`
- Tooling: `uv` (deps/venv), Ruff (lint/format), pytest, mypy/pyright

**Shared**
- **JSON Schema** as the single source of truth for data files: TS types are generated from it, the UI validates with Ajv, and the server validates with `jsonschema` using the same files. No hand-written duplicates, so frontend and backend can't drift (ADR 0003).

**Packaging & CI**
- PyInstaller (one-file/one-dir) per OS, bundling the built React assets.
- Installers: Windows **.exe setup** (Inno Setup; WiX 6+ needs an extra EULA), macOS **.dmg** (+ notarisation later), Linux **AppImage** (+ .deb later).
- GitHub Actions matrix (windows/macos/ubuntu) — PyInstaller can't cross-compile, so each OS builds itself.
- Later: `pipx install waystone` / `uvx waystone` for command-line install.

### 5.4 Repository layout (monorepo)

```
Waystone/
  apps/
    web/                  # React SPA
    server/               # Python FastAPI app + launcher
  packages/
    schema/               # JSON Schemas + generated TS types + validators
    core/                 # system-agnostic domain logic (TS)
    system-dnd5e-2024/    # rules engine, builder steps, sheet definitions (TS)
    ui/                   # design system / custom components
  content/
    srd-5.2/              # content pack (JSON) + LICENSE/attribution
  locales/
    en/ ...               # translation files
  packaging/              # PyInstaller build script, Inno Setup, dmg, AppImage configs
  docs/
    PLANNING.md
    adr/                  # Architecture Decision Records
  LICENSE                 # AGPL-3.0
```
Package manager: **pnpm** workspaces (JS) + **uv** (Python).

---

## 6. Data model & storage

### 6.1 Concepts
- **Library** — a folder the user opens (e.g. `OneDrive/Waystone`). Contains worlds and shared homebrew packs.
- **World** — a setting. Holds places, factions, NPCs, lore, etc. Can host several campaigns.
- **Campaign** — a game run in a world with a system/ruleset, players, PCs, sessions.
- **Entity** — the universal unit: character, NPC, monster, location, item, faction, note, … Every entity has:
  - `id` (ULID), `type`, `name`, `tags`, `createdAt`, `updatedAt`, `schemaVersion`
  - `visibility`: `dm` | `players` (default `dm`), optionally per-section overrides
  - `links`: typed references to other entities (basis for relationship map later)
  - `system`: system-specific data (e.g. the 5e character block), validated by the system module
- **Content pack** — rules content (SRD, homebrew): spells, items, monsters, classes, … referenced by stable keys (`srd-5.2:spell:fireball`).
- **Event log** — append-only records (rolls, level-ups, combat results) for future statistics.

### 6.2 Folder layout (one file per entity)

```
MyLibrary/
  library.json
  packs/
    my-homebrew/  pack.json, spells/*.json, items/*.json, monsters/*.json
  worlds/
    <world-slug>-<id>/
      world.json
      entities/
        npcs/<id>.json
        locations/<id>.json
        ...
      campaigns/
        <campaign-slug>-<id>/
          campaign.json
          players/<id>.json
          characters/<id>.json
          events/2026-12.jsonl        # append-only event log, monthly
      assets/                          # images, portraits, maps
  .waystone/                           # regenerable cache (search index etc.)
```

- **One file per entity** keeps OneDrive conflicts small and diffs readable.
- **Writes are atomic** (write temp file → rename).
- **Schema versioning + migrations** on load; never silently drop unknown fields.
- `.waystone/` cache is disposable and rebuilt if missing or stale.

### 6.3 Sync & conflicts (OneDrive and similar)
- File watcher picks up external changes and refreshes the UI.
- **Last save wins**, but: detect when a file changed on disk since it was loaded and warn before overwriting.
- Detect sync-tool conflict copies (e.g. `file-DESKTOP-ABC.json`) and surface them in a "Conflicts" panel to choose a version.

### 6.4 DM / player permissions
**Important caveat:** if players get access to the DM's actual folder, they can read the raw JSON, including secrets. A UI-only "hidden" flag is not real protection.

**MVP approach — "Publish player view":**
- The DM chooses a separate **player share folder** (e.g. a OneDrive folder shared read-only with players).
- "Publish" exports **only player-visible entities/fields** into that folder (same format, secrets stripped).
- Players open that folder in Waystone in **read-only player mode**.
- Re-publishing updates it (manual button first; optional auto-publish later).

Later options: per-player visibility (e.g. "only Alice knows this"), player editing of their own character (with last-save-wins + conflict warning), LAN live mode.

### 6.5 Data safety across app versions
**Requirement: installing, updating, downgrading or uninstalling Waystone must never lose, corrupt or silently overwrite user data.** This is a release blocker: no release ships unless it meets every rule below.

**Rules**
1. **User data never lives in the install folder.** Installers, updates and uninstalls touch only program files. Libraries are wherever the user put them; app settings are in the per-user config folder.
2. **Old data is always readable.** Every format a released version could write must keep opening in all later versions, through migrations. Support for an old format is never removed.
3. **Snapshot before upgrading data.** When a newer app first opens a library that contains older-format documents, it takes a full snapshot (zip) of the library *before* writing anything in the new format. Snapshots go to a local backup folder, not the synced library, so OneDrive doesn't duplicate them. The DM can restore a snapshot from the app.
4. **Library format version.** `library.json` records the newest format and app version that wrote to it. If an *older* app opens a library written by a newer one, the whole library opens **read-only** with a clear "update Waystone" message, not just individual documents. Nothing is downgraded automatically.
5. **Migrations are pure and fail safe.** A migration only transforms data in memory. If any migration fails, the document (or library) opens read-only with the error reported; nothing is partially written.
6. **No silent field loss.** Migrations and the UI preserve fields they don't recognise. The UI edits by merging changes into the loaded document, never by rebuilding it from form state. Validation rejects a bad write; it never "cleans" data.
7. **Never overwrite unseen changes.** Every save names the revision it replaces (§6.3). Conflict copies from sync tools are never deleted automatically.
8. **Deletes are recoverable.** Deleting moves documents to a library-level trash, which the DM empties explicitly.
9. **Writes are atomic and validated** (temp file + rename, schema check before write), so a crash or power cut can't leave a half-written file.

**How it's enforced**
- A **migration fixture corpus** (`packages/schema/fixtures/<app-version>/`). Every release adds sample documents in its format. CI checks that all fixtures from every past release open, migrate, validate and keep unknown fields.
- **Upgrade tests** in CI: open a library made by the previous release with the new build, check the snapshot was taken and nothing changed on disk until the first save.
- **Release checklist** item: "format changed? → schema version bumped, migration and fixtures added, upgrade test passing" (`docs/RELEASING.md`, step 3).

**Status (2026-12-26)**
- Already in place: atomic writes, revision checks, schema validation before writes, migrate-on-read, read-only for documents from newer versions (ADR 0002, ADR 0003).
- Already in place: **trash** (rule 8). Deletes move documents or whole world/campaign folders to `.trash/` inside the library (so it syncs), with the revision check of rule 7; only the DM empties it (ADR 0002).
- Already in place: the Windows installer only writes and removes files in the program folder; upgrade and uninstall were verified to leave settings and logs untouched.
- Already in place: **library format version** (`formatVersion` + `formatWrittenBy` in `library.json`). A newer-format library opens fully read-only (`newer_format`). An older-format library also opens fully read-only (`upgrade_required`) until pre-upgrade snapshots exist. Opening a library never writes to it, and the server owns the format fields (ADR 0002).
- Done (2026-12-28, issue #1): **pre-upgrade snapshots + restore** (rule 3). An older-format library still opens read-only and opening never writes; **Back up and upgrade** zips the whole library (all but the `.waystone/` cache) to a local folder outside the library (`%LOCALAPPDATA%\Waystone\snapshots\<library id>\`), checks the zip reads back, then runs any layout steps, rewrites documents still in an older format, and writes the new format to `library.json` last (so an interrupted upgrade is simply run again). Settings lists a library's snapshots; restoring one first snapshots the library as it is, so a restore can be undone too. Snapshots can also be taken by hand.
- Done (2026-12-29, issue #3): **fixture corpus + upgrade tests**. `packages/schema/fixtures/<version>/` holds each release's library (`pnpm fixtures:add`; 0.0.1 is the demo library, with unknown `ext` data in every kind), frozen by `MANIFEST.sha256`. CI opens, migrates and validates every set's documents (server and UI validators), checks unknown fields survive, that opening writes nothing, and that upgrading each set keeps a snapshot identical to it. CI also fails when the app's version has no set, so a release can't skip it.

---

## 7. System module: D&D 5e (2024 / SRD 5.2)

### 7.1 System plug-in interface (core ↔ system)
A system module provides:
- **Schemas** for its entity data (character, NPC stat block, monster, spell, item…)
- **Content types** it understands and how to render them
- **Rules engine**: derived values from base data + modifiers
- **Builder definition**: the ordered steps for character creation
- **Sheet definitions**: layouts for full character sheet and light stat block
- **Localisation keys** for its terms

### 7.2 Rules engine: modifiers pipeline
- Character = **base choices** (class, species, background, ability scores, level, choices made) + **granted features** from content.
- Features emit **modifiers/effects** (e.g. `+2 to Dexterity`, `proficiency: Stealth`, `AC formula: 10 + DEX + WIS`, `speed +10`).
- Derived stats (ability modifiers, proficiency bonus, saves, skills, passive perception, AC, initiative, HP, spell save DC, attack bonus, spell slots, carrying capacity…) are computed by a pure, memoised, unit-tested function.
- The same engine later powers **level-up/progression**, **combat** (conditions as effects), and **homebrew** (homebrew features declare modifiers in the same format).
- The sheet always shows **why** a number is what it is (hover → breakdown of contributing modifiers).

### 7.3 Character builder (2024 order)
1. **Class** (and level if starting above 1; subclass when applicable)
2. **Origin** — Background (ability score increases, origin feat, skills, tool, equipment), Species, Languages
3. **Ability scores** — Standard array / Point buy / Roll (with logged rolls) / Manual; then apply background increases (+2/+1 or +1/+1/+1)
4. **Alignment**
5. **Equipment** — starting packages or gold
6. **Spells** (if a spellcaster) — filtered to what is legal for class/level
7. **Details** — name, portrait, appearance, personality, backstory, player assignment
8. **Review** — full sheet preview with validation warnings; save

Each step validates, can be revisited, and shows a live mini-sheet preview. Drafts are auto-saved.

### 7.4 NPC & monster sheets
- **Light stat block:** name, type/size, AC, HP, speed, ability scores, saves/skills, senses, languages, CR/XP, traits, actions, reactions, legendary actions, notes.
- Can be created from a compendium monster (copy + customise) or from scratch.
- Optional sections (backstory, relationships, motivations) can be turned on for unique NPCs.

---

## 8. UX, design & performance

### 8.1 Design direction
- A **distinctive fantasy-flavoured visual identity** — rich, atmospheric, animated — but always readable and fast. **Arcane Night**, dark only for now (a light theme or per-campaign moods can come later through the tokens). See docs/design/README.md.
- Own **design system** (tokens for colour, type, spacing, motion) in `packages/ui`.
- Custom components built as we go: character sheet, stat block, ability score dials, spell cards, builder stepper, compendium browser, (later) initiative tracker, dice roller, relationship graph, map viewer.
- Keyboard-first: command palette (Ctrl/Cmd+K) for search and actions.
- Accessibility: WCAG 2.2 AA contrast, full keyboard navigation, reduced-motion support.

### 8.2 Performance budget (enforced in CI where possible)
| Metric | Target |
|---|---|
| App launch → usable UI | < 2 s |
| Route/page navigation | < 100 ms |
| Search results while typing (10k entities + compendium) | < 50 ms |
| Sheet recalculation after an edit | < 16 ms (one frame) |
| Animations | 60 fps, no layout thrash |
| Initial JS bundle (gzipped) | < 300 KB, rest code-split |

Techniques: lazy loading per route, virtualised lists, search/indexing in a Web Worker, memoised rules engine, in-memory index of entity metadata, load full entities on demand.

### 8.3 Internationalisation
- All UI strings via i18next keys; ICU plurals/genders; `Intl` date/number formatting.
- Locale files in `locales/<lang>/`. A pseudo-locale (e.g. stretched/accented text) in dev to catch hard-coded strings and layout issues.
- **Content** (SRD text) is English in the MVP; content packs support localised variants later (`name: { en, hu, … }` or per-locale pack overlays).
- Lint rule to block raw strings in JSX.

---

## 9. Quality & engineering practices
- Monorepo CI on GitHub Actions: lint, type-check, unit tests, e2e smoke test, build installers on all 3 OSes.
- Rules engine has high unit test coverage with known-good characters as fixtures.
- Data safety (§6.5): migration fixture corpus from every release, upgrade tests in CI, and a release checklist item for format changes.
- Architecture Decision Records in `docs/adr/` for significant choices.
- Conventional commits; semantic versioning; CHANGELOG. Done (2026-12-29, issue #4): one version for the whole app (`apps/server/pyproject.toml`, copied everywhere by `pnpm release:prepare`, checked in CI by `pnpm version:check`), `CHANGELOG.md`, the release checklist in `docs/RELEASING.md`, and a release workflow that builds a `v*` tag on every OS into a draft GitHub release.
- CONTRIBUTING.md and CODE_OF_CONDUCT.md (Contributor Covenant 2.1, adapted) — done 2026-12-29, issue #8.

---

## 10. Roadmap

### Phase 0 — Foundations
- [x] Repo scaffold (monorepo, tooling, lint/format, CI) — 2026-12-26
- [x] **Packaging spike:** React + FastAPI → single `Waystone.exe` on Windows (16 MB, ~1.8 s to first response; see ADR 0001). CI builds macOS/Linux (untested)
- [x] Windows installer (Inno Setup, per-user, one-dir layout for faster start-up) + tray control and single instance
- [x] i18n plumbing (i18next, typed keys, pseudo-locale) — 2026-12-26
- [x] Storage service (library open/create, atomic writes, revisions, watcher + live change stream, conflict-copy detection, schema versioning, event log) + TS storage adapter — 2026-12-26, see ADR 0002
- [x] JSON Schema package (core kinds: library, world, campaign, player; event record) + generated TS types, Ajv validators, server-side validation — 2026-12-26, see ADR 0003
- [x] Design system "Arcane Night" (tokens, bundled fonts, Radix-based components, moments for critical points) + app shell (sidebar, read-only banner, Ctrl+K palette, density, settings, create/open library) — 2026-12-26, see docs/design/README.md
- [x] SRD 5.2.1 content pipeline (ADR 0004) + **spells** (339, cross-checked against all class spell lists) — 2026-12-27
- [x] **Classes** (12, with level tables, 174 features, option lists), **subclasses** (12, 58 features), **species** (9), **backgrounds** (4), **feats** (17). Level tables cross-checked against feature descriptions; backgrounds against feats — 2026-12-27
- [x] **Equipment** (233 items: 38 weapons, 13 armor, 25 tools, 82 gear, ammunition, focuses, mounts, tack, vessels, lifestyles, food, lodging, services) + 18 weapon property/mastery definitions. Gear table cross-checked against gear descriptions, coin values against the Coin Values table — 2026-12-27
- [x] **Monsters**: 330 stat blocks (235 A–Z in 177 groups + 95 animals) with structured AC, initiative, HP, speeds, abilities and saves, skills, senses, CR/XP/PB, traits, actions (420 attacks, 142 saves, usage limits), legendary actions; plus the 4 summoned creatures' stat blocks inside spells. Arithmetic cross-checks against the Monsters chapter's XP, PB and Hit Die tables — 2026-12-27
- [x] **Magic items**: 258 (category, base item, rarities with variants, attunement and who can attune, description with tables, stat blocks of creatures they create). Categories and rarities checked against the chapter's own rules, specific base items against Equipment — 2026-12-27
- [x] **Rules Glossary**: 155 rules (15 conditions, 12 actions, 6 areas of effect, 5 hazards, 3 attitudes, 114 general terms) and 33 abbreviations. Tags, term lists, “See also” references and creature types cross-checked — 2026-12-27
- [x] **Gameplay Toolbox**: 8 reference sections (travel, creating a background, curses and contagions, environmental effects, fear and stress, poison, traps, combat encounters), 8 traps, 14 poisons (as items), 4 DM tables incl. XP Budget per Character. Plus a pack-wide check of all 1,112 printed damage averages — 2026-12-27
- [x] **Rules chapters as reference text**: 45 sections (Legal Information, Playing the Game, Character Creation, the rules parts of Character Origins, Feats, Equipment, Spells, Magic Items and Monsters) + the Multiclass Spellcaster spell-slot table (checked against the Wizard's). Attribution checked word for word against the Legal Information page. **The SRD 5.2.1 is now fully extracted.** — 2026-12-27
- [x] Library format version + library-wide read-only (§6.5) — 2026-12-26
- [ ] Data safety, remaining (§6.5): pre-upgrade snapshots + restore (#1), migration fixture corpus + upgrade tests in CI (#3). Trash (#2) done in 1.2

Outstanding work is tracked as GitHub issues. **Before the first public release** (label `release-blocker`): all done (2026-12-29): #1 snapshots + restore, #3 fixture corpus + upgrade tests, #4 release checklist + CHANGELOG + versioning, #8 CONTRIBUTING + code of conduct. Deferred until Waystone is distributed widely: #5 code signing, #7 name/trademark check. Also open: #6 macOS/Linux packaging and testing, #9 e2e smoke test, #10 performance budget in CI, #11 lint rule against raw JSX strings, #12 first test locale. Rules and builder gaps (label `rules`): #14 class feature effects, #15 magic items, conditions and encumbrance, #16 spell validation and the Wizard's spellbook. Smaller: #17 move a character to another campaign. Done: #18 reopen the last library on start; #10 initial-JavaScript budget checked in CI (pages load on demand; 188 KB of 300 KB gzipped on 2026-12-27).

### Phase 1 — MVP
Order of work (each step ends green, committed and pushed):
- [x] **1.1 Worlds & campaigns:** create, browse and edit worlds and campaigns in the open library (home dashboard, Worlds and Campaigns pages, detail pages with in-place editing). A save writes only the changed fields on top of the version editing started from (§6.5 rule 6) and names the revision it replaces. If the file changed meanwhile, changes to other fields are kept automatically; if the same fields changed, the user chooses whose version wins (rule 7). Views refresh live from the change stream — 2026-12-27
- [x] **1.2 Trash (#2):** deleting a world or campaign moves its whole folder (campaigns, notes, event log) into the library's `.trash/`; every document delete through the API goes there too. The Trash page restores items (never over something new) or deletes them forever after confirming — 2026-12-27
- [x] **1.3 Compendium:** the bundled SRD 5.2.1 pack served read-only (`/api/packs`: a 24 KB gzipped search index, whole kinds on demand), a compendium with 14 categories and URL-kept filters, per-kind entry views (spell cards, 2024 stat blocks, class tables...), italic names linked to their entries, the CC-BY attribution, and compendium results in Ctrl+K — 2026-12-27
- [x] **1.4 Players:** the real people in a campaign, on the campaign page: add, edit (name, pronouns, playing or inactive, private notes for contact details and availability) and remove into the trash. Stored as `<campaign>/players/<id>.json`; the files in that folder are the list, so `campaign.playerIds` stays unused. Their characters follow in 1.6 — 2026-12-27
- [x] **1.5 Rules engine** (`packages/system-dnd5e-2024`, ADR 0005): the character document stores choices (`build`) and play state, never derived numbers. A memoised calculator derives abilities, saves, skills, passive Perception, Initiative, HP, AC, attacks, spellcasting and spell slots (single, multiclass, Pact Magic), each with the parts it is made of, and reports rule problems. Checked against hand-worked characters and every class's table at every level — 2026-12-27
- [x] **1.6 Character builder + sheet:** characters live in `<campaign>/characters/`, are listed on the Characters page and their campaign, and are assigned to a player. A six-step 2024 builder for level 1 characters: class (skills, Fighting Style, weapon masteries, Expertise, Divine/Primal Order, invocation), origin (background with its ability increases and feat, species with size, skills, lineage and Human Origin feat), ability scores (Standard Array, Point Buy, rolled, manual), starting equipment parsed into pack items, spells (class cantrips and prepared spells, Magic Initiate) and details. A live summary, a to-do list per step and the engine's rule checks guide it. The sheet shows every number with its parts and tracks HP, temporary HP, spell slots and long rests. Higher levels come with the level-up flow (Phase 2) — 2026-12-27
- [x] **1.7 NPC & monster light sheets:** NPCs and creatures belong to a world (`worlds/<world>/entities/npcs/`) with attitude (2024 Friendly/Indifferent/Hostile), status, location, faction, description and DM notes. Their light stat block is copied from a compendium monster (from the NPCs & monsters page or a monster's compendium page) or written from scratch, and stays freely editable; listed on the NPCs & monsters page and on their world — 2026-12-27
- [x] **1.8 Visibility + publish player view + read-only player mode** (§6.4, ADR 0006): **Publish player view** (top bar and Ctrl+K) writes only what players may see, with visible parents, into an empty folder or an earlier player view of the same library, stripping DM notes, DM-only links and NPC stat blocks; it never writes anywhere else. Players open that folder as a read-only player view. Characters default to visible, with a toggle in the builder — 2026-12-27
- [ ] **1.9 Installers for macOS and Linux (#6)** (after the campaign details below, decision 2026-12-27)

### Phase 1b — Campaign details (prioritised, decision 2026-12-27)
Recording what a campaign is made of: places, factions, lore, the NPCs involved, and quests with their objectives and possible rewards. Brought forward from Phase 4.

**Model.** Each item is its own document (one file each, §6.2) with structured fields plus a Markdown description, tags, DM notes and visibility, so the player view (ADR 0006) covers it like everything else.

| Belongs to | Kind | Main fields |
|---|---|---|
| World | **Location** | type (region, city, town, village, dungeon, building, landmark, other), parent location (a tavern in a city in a region), notable NPCs, factions present |
| World | **Faction** | goals, leader and members (links to NPCs), attitude toward the party |
| World | **Lore** | category (history, religion, legend, culture, other), text |
| World | **NPC** (exists, 1.7) | location and faction become links instead of free text |
| Campaign | **Quest** | status (rumoured, active, completed, failed, abandoned), quest giver (NPC), locations, a checklist of objectives (each can be DM-only), **possible rewards**: compendium items, coins, XP or free text |
| Campaign | **Involves** | which world locations, NPCs and factions appear in this campaign, so its pages show only those |

World-level items are shared by every campaign in that world; quests belong to one campaign. Rewards are recorded as *possible* rewards only; handing them out to characters (inventory, XP) is not planned. Maps with pins come later (Phase 4).

**Links.** `@Name` in any Markdown text links to that item; every item lists what mentions it (backlinks). The same typed links later feed the relationship map (Phase 4).

**Screens.** Campaign page tabs: Overview · Quests · Locations · NPCs · Factions · Lore · Players & characters. The world page gets the same tabs except Quests. Ctrl+K finds every item.

**Order of work** (each step ends green, committed and pushed; the player view covers each kind as it lands):
- [x] **1b.1 Locations** with their hierarchy (region → city → building; a deleted parent puts its places at the top level, a place can't move inside itself); NPCs linked to a location; a campaign's involved locations and NPCs; world and campaign pages in tabs; the player view drops references to anything hidden — 2026-12-27
- [x] **1b.2 Quests** (`<campaign>/quests/`) with status, quest giver, locations, a checklist of objectives (ticked off in play, reorderable, each can be secret) and possible rewards (compendium items, coins, XP or free text; new rewards start secret). Shown on the campaign's Quests tab by status, and on the giver's and the places' pages; the player view leaves out secret objectives and rewards — 2026-12-27
- [x] **1b.3 Factions and lore**: factions (goals, attitude, leader, base location; members are the NPCs linked to them) and lore entries by category, on the world's Factions and Lore tabs; NPCs linked to a faction; campaigns record the factions and lore they involve; a location lists the factions based there; the player view drops links to a hidden leader, base or faction — 2026-12-27
- [x] **1b.4 `@mentions` and backlinks** (ADR 0007): typing `@` in any Markdown text box suggests the library's worlds, campaigns, places, NPCs, factions, lore, quests and characters and inserts `@[Name](kind:id)`; pages render it as a link with the current name; every page lists what mentions it; the player view turns mentions of hidden things into plain text — 2026-12-27

### Phase 2 — Progression & homebrew
- [x] **Level-up flow** (the **Level up** button on the sheet), for every class and for multiclassing: pick the class (a new class warns when the multiclassing prerequisites of 13 aren't met), Hit Points (fixed or a recorded roll; current Hit Points rise with the maximum), then only the choices the level brings, read from the class table: subclass, Ability Score Improvement or a General feat, Epic Boon, Fighting Style, Expertise, weapon masteries, Eldritch Invocations (with their level prerequisites), Metamagic, a new class's level 1 choices and multiclass skill; spells reuse the builder's step; a before/after summary and a to-do list hold back the save until everything is chosen. Each level-up is logged as a `character.levelUp` event — 2026-12-27
- Spell reference with "when can this be learned/cast" (class, level, slots, preparation)
- [x] **Homebrew species (races)** (ADR 0008): a Homebrew page with a species editor (creature type, sizes, speed, description, traits, and rules: skill choices, an Origin feat, named choices such as a lineage, extra Hit Points per level). Library-wide in `packs/homebrew/`, shown in the compendium and the builder next to the SRD and marked Homebrew; DM-only until shared, then published with the player view — 2026-12-27
- [x] **Homebrew spells, equipment and creatures** (ADR 0008): editors that ask for the numbers and write the printed text the way the SRD does (checked against every SRD spell, item and stat block). Spells (level, school, class lists, casting time, range, components, duration) can be prepared by the classes they list; weapons and armor work on character sheets (attacks, proficiency, mastery, AC); creatures get saves, skills, initiative, Hit Points, passive Perception and XP from their scores and challenge rating, and can be added to a world as NPCs like SRD monsters — 2026-12-27
- [x] **Homebrew magic items** (ADR 0008): category, what a magic weapon or armor is built on, rarity, attunement (and by whom), text, and what the sheet adds while it is equipped and attuned: a weapon's or armor's +N, AC, AC without armor, saving throws, spell attacks, or setting an ability score. Carried, equipped and attuned in the builder like SRD items — 2026-12-27
- [x] **Homebrew feats and backgrounds** (ADR 0008): feats by category with a prerequisite, text and what the builder and sheet use (skill choices, Proficiency Bonus to Initiative, Hit Points per level, AC while armored, ranged attack bonus); backgrounds with their three abilities, Origin feat (homebrew ones too; Magic Initiate with its spell list), two skills, a tool and equipment options. The builder asks for a feat's skills wherever it is taken (background, species, Ability Score Improvement). The SRD 5.2.1 has only four backgrounds (Acolyte, Criminal, Sage, Soldier) and four Origin feats; the others in the Player's Handbook aren't open content, so they are entered as homebrew — 2026-12-27
- [x] **Homebrew classes and subclasses** (ADR 0008): a class editor for core traits (primary ability, Hit Point Die, saves, skills, weapon and armor training, tools, starting equipment), spellcasting like an SRD class (its spell columns are copied; full, half or Pact Magic; optional spellbook), Unarmored Defense, the subclass, Ability Score Improvement and Epic Boon levels, its own features and table columns (resources), and multiclassing. The level table and printed traits are written the way the SRD writes them (checked against all twelve SRD classes), so the builder, sheet, level-up flow and multiclassing work as for SRD classes. Subclasses extend SRD or homebrew classes at the class's subclass levels — 2026-12-27
- Monster catalogue for the DM
- SRD 5.1 (2014) system module

### Phase 3 — Running the game
- [x] **3.1 Dice roller**: a dice tray from the top bar (and Ctrl+K): quick dice, any expression (`2d6 + 3`, `4d6kh3`, `d%`), Advantage or Disadvantage for the next d20, natural 20s and 1s celebrated. Every value on a character sheet rolls with a click (skills, saves, ability checks, Initiative, attacks and damage, spell attacks; Shift-click for Advantage, Alt-click for Disadvantage). Rolls go to the campaign's event log as `roll` events (expression, total, every die, label, character) and the tray shows the campaign's recent rolls, live across windows; a read-only library rolls without keeping them. Fair dice from the browser's cryptographic random numbers — 2026-12-27
- [x] **3.2 Sessions**: a campaign's Sessions tab; each session (`<campaign>/sessions/<id>.json`) has a number, name, date, attendance (the campaign's players), a recap for the players (with `@mentions`, so places and people list the sessions that mention them) and DM notes. **Start session** and **End session** mark when it was played; its **session log** shows the campaign's logged rolls and level-ups in between, live while it runs. The player view shares recaps, never DM notes or the event log. Sessions can be mentioned like other entries — 2026-12-27

**The session dashboard** (design 2026-12-28: a canvas with Play, a fight, Prepare and Wrap-up). A session has three modes: Prepare (before), Play (during, a game-HUD-like dashboard: the party down the left with quick actions, the scene in the centre, the map with time and weather top right, the session log on the right, an action bar at the bottom) and Wrap-up (after). Everything done in Play becomes a log entry, and Wrap-up builds on the log. Delivered in pieces, each usable on its own:
- 3.3 **Play screen and party**: the three modes on the session page; the party from the real characters (live HP, conditions, concentration, Heroic Inspiration, attendance) with quick actions that write to their sheets; the session log with a quick-note box and filters
- [x] 3.4 **The scene**: Play's centre shows where the party is (the campaign's `partyLocationId`, kept between sessions): the place and what it's in, its read-aloud text (a new, DM-only field on locations), the NPCs linked to it (attitude changes saved to the NPC; "Met" logged) and the campaign's secrets and clues found there or anywhere (`secrets` on the campaign, DM-only; ticking one logs it). The party moves from nearby places (what it's in, what's inside, neighbours) or a picker of the world's places, each move logged; the log moves to the right rail with a Story filter — 2026-12-28
- [x] 3.5 **Quests in play**: Play lists the campaign's active quests (objectives to tick, secret ones marked; Complete or Fail) and rumoured ones (Activate), those taking place where the party is first and marked Here. Each change is saved to the quest and logged — 2026-12-28
- [x] 3.6 **Time, weather and rests**: the campaign's `clock` (day number + minutes, so calendars can name days later; weather) at the top of Play's right rail, with the part of the day and its light; time passes by 10 minutes, 1 or 8 hours, or is set; the weather is picked from a list. A short rest lets each character here spend Hit Point Dice (rolled in the dice tray with Constitution) and brings back Pact Magic slots; a long rest applies the sheet's Long Rest to everyone here. Each is logged — 2026-12-28
- [x] 3.7 **Encounter builder**: encounters in the campaign (`encounter` documents: groups of SRD, homebrew or NPC monsters with a count, a place, treasure in the quest rewards' form, tactics) on the campaign's Encounters tab and their own page. Difficulty isn't stored: the 2024 XP budget (Low / Moderate / High per character level, summed for the party) is worked out when shown, so it follows the party as it levels; an NPC's XP comes from its source monster or its challenge line. Play shows the ready encounters, those at the party's place first; Start fight comes with 3.8 — 2026-12-28
- [x] 3.8 **Combat tracker**: started from a ready encounter or improvised; the running fight is the session's `fight` (turn order, round, creatures' HP, conditions and concentration), kept out of the player view. Initiative is rolled for monsters and entered or rolled for characters; Next turn skips those out of the fight and counts rounds; each card has a target (the last one aimed at, or the first foe standing): a creature's attack is rolled against the target's AC, and Hit rolls the damage (dice doubled on a natural 20) onto the target; a save-based action's damage goes on in full or halved; a character's card lists their weapons (from the sheet) and the spells they can cast (read from the spells' text: spell attacks, saves with half damage, healing, cantrips scaled by level; a levelled spell spends a slot); players usually roll at the table, so their totals are typed in (the attack checked against AC, a natural 20 ticked), with Roll here for those who don't, while the DM's creatures roll at once but can be typed over; typed totals (initiative, attacks, damage, healing) are logged as rolls "rolled at the table", and Play's party rail has a form to log any other table roll (a check, a save); all logged with who dealt it; its traits and everyone's concentration show under "Keep an eye on", and damage to a concentrating combatant gives the save's DC. Characters' HP, conditions, concentration and death saves (2024: damage at 0 HP is a failure, a critical hit two, massive damage kills outright; a 1 two failures, a 20 back with 1 HP) go to their sheets, and their turn brings up their quick actions. Ending it logs the XP of the creatures defeated (all of them when won) and marks the encounter fought. Also: an encounter's secret treasure stays out of the player view — 2026-12-28
- [x] 3.9 **Prepare mode**: last time's recap and loose threads (the previous session's `threads`, ticked off as they're picked up), the party as it stands (level, HP, Heroic Inspiration, who's coming), a "Before you start" `checklist` (with the usual items offered); the planned `scenes` in order (a plan, not a script: title, what's meant to happen, kinds, place, NPCs, an encounter with its difficulty and budget meter, notes; clues and read-aloud at the place shown), reordered and edited in place; the quest hooks (active and rumoured) and the campaign's secrets and clues (campaign-wide, optionally tied to a place). Play shows the plan to tick scenes off as they're played (logged). Scenes, threads and the checklist stay out of the player view — 2026-12-28
- [x] 3.10 **Wrap-up mode**, all read from the session's log: the XP of its fights and completed quests (for the record; milestone levelling, so each character who played has a Level up button); the loot to share out (a won encounter's treasure, a completed quest's rewards) given once each (`awarded`) into a character's equipment, coins split between those who played or added to their purse; a recap drafted from the log (places, NPCs met, attitudes, clues found, quests, fights, level-ups, rests; names as @mentions) then edited, and shown to players when the DM says; what changed in the world (saved as it happened in play, listed for the record, with where the party ended); this session's loose threads, the DM's notes from play offered as threads; the next session opened, or created with its date and what to prepare. Party stash and attunement prompts: later — 2026-12-28
- [x] 3.11 **Action bar**: Play's hotbar, pinned to the bottom, each action a key away when the keyboard isn't in a field: 1 the dice tray, 2 a secret roll (shown only in the bar, never in the dice tray the table may see, logged marked secret), 3 the quick note, 4 the fight (the encounters to start, initiative, then the next turn), 5 move the party, 6 an hour passes, 7 / 8 a short or long rest, R a rules lookup (rules, conditions, spells, monsters and items from the compendium and homebrew, read in a dialog), ? the keys. The panels keep their own actions; the bar asks for them by name — 2026-12-28

Deferred (decision 2026-12-28), each addable later without reshaping data: XP tracking (done 2026-12-31, #26: `campaign.advancement` picks milestone or XP; characters' `xp` and `xpHistory`, a session's `xpAwarded`), handouts (need pictures stored in the library, which Phase 3b brings), calendars (in-game time is a day number), the map itself (now Phase 3b) and a player-facing second screen (Phase 4).

### Phase 3b — Maps (pulled forward from Phase 4, decision 2026-12-28)
**The atlas.** A world's maps work like one zoomable map, as in Apple or Google Maps: each map is a picture (uploaded, or drawn in Waystone) of one location, and a child location's map is *placed* on its parent's map (where the city sits on the region map, sized and turned to line up). Zooming into a placed map fades into it, aligned, and so on down: region › city › building. Every level is its own image at its own scale, so nothing needs one gigantic picture. Maps are made and edited outside sessions; Play then uses them. Design: the "Waystone Maps" canvas (2026-12-28: the atlas zooming through three levels, editing with pins and placing a child map, the drawing tool, the Maps tab, Play's mini map with travel).

Decisions (2026-12-28): maps are **uploaded or drawn** in a simple built-in tool; a location can have **several maps** (floors, later versions), one of them its default, all sharing its placement; **battle maps** with tokens come later, after M8.

Data, in short: pictures in `worlds/<world>/assets/`; a `map` document per map in `worlds/<world>/maps/<id>.json` (its location, name, default or not, its picture or its drawing, its scale and grid, its pins, labels and areas, and its placement in the parent location's default map), each pin and area DM-only or shared. A drawn map is shapes, not pixels: editable, sharp at any zoom, small to sync.

Delivered in pieces, each usable on its own:
- [x] M1 **Pictures in the library**: upload (PNG, JPEG, WebP, checked by decoding them; up to 40 MB and 16384 px a side), stored as `worlds/<world>/assets/<ULID>.<ext>` beside the world's documents (synced and backed up like them, never changed once stored, so cached for good), smaller copies (256, 1024, 2048 px wide, WebP) made when first asked for and kept in the regenerable `.waystone/assets/` cache, deleted pictures in the trash like documents; the player view copies only the pictures shared documents use. First use: a picture for locations and a portrait for NPCs (`picture`: the asset, its size, what it shows), uploaded in their forms; a replaced picture goes to the trash once the document is saved, one uploaded in an edit that's cancelled goes too. Smaller copies, not tiling, for now (decision 2026-12-28) — 2026-12-28
- [x] M2 **Maps and the viewer**: the `map` kind (`worlds/<world>/maps/<id>.json`: the place it shows, or none for the whole world; name, summary, picture, `order` among the place's maps, the first its default; tags, visibility, DM notes); the world's **Maps** tab (maps by place, nested as the places are, with New map), a place's **Maps of this place** (its maps in order, the default marked, moved earlier or later), a new map from an uploaded picture (named after its place unless named); the map's page with breadcrumbs, the place's other maps one click away, edit and delete (to the trash with its picture); the viewer: drag, wheel or pinch to zoom at the pointer, buttons, keys (arrows, + / -, 0 to fit), a smaller copy zoomed out and a sharper one as you zoom in (the copy on screen stays until the next has loaded); shared maps and their pictures in the player view. The scale bar comes with the scale (M6) — 2026-12-28
- [x] M3 **Pins and labels**: positions are fractions of the picture, so they survive a replaced picture; an edit mode (Select, Pin, Label: click the map to drop one, drag to move it, a drag of the map still pans); a pin links to a place, NPC, encounter or quest (named after it unless given a label) or is just a note, with an icon, a colour and who sees it (DM only by default); labels are names written on the map in its lettering, growing and shrinking with it (small, medium, large; shared by default); "On this map" lists the pins and opens what one stands for; places and NPCs say which maps they're pinned on, opening the map at the pin (`?pin=`, centred and zoomed in); the player view keeps only shared pins and labels, and a pin linked to something hidden keeps its place but loses the link — 2026-12-28
- [x] M4 **Nested maps (the atlas)**: a map's `placement` on another map (centre and width as fractions of that map, and a turn; its height from its own shape), shared by its place's other maps (floors, versions) that have none of their own; placing in a map's edit mode (Place a map: the maps of elsewhere, not one this map sits inside; see-through over the map, moved, sized from a corner and turned by a handle, or with sliders and nudge buttons from the keyboard; taken off again); the atlas: a placed map shows as a dashed frame with its place's name, fades into its own picture as it fills the view, then shows its pins and labels and the maps placed on it, and so on down (nothing too small to see is loaded), zooming as deep as the smallest map needs; breadcrumbs of the levels you're in, "Places with their own map" to zoom into, the place's maps switched in place, "Looking at" the level's own map; View as players hides DM-only pins, labels and maps; the view kept in the address (`?at=x,y,zoom`); a map placed on a hidden map stands alone in the player view — 2026-12-28
- [x] M5 **The drawing tool**: a map's `drawing` is shapes, not pixels (its size, a background, a grid, and its shapes in order: freehand strokes for terrain and paths, areas, buildings, stamps), drawn as SVG: sharp at any zoom, editable, small to sync. New map offers drawing on blank parchment or grid paper at a chosen size; a picture map can be drawn over to trace it. The drawing page: terrain brushes (land, water, forest, hills, swamp, painted with patterns), paths (road, river, wall) smoothed as they're drawn, buildings (drag a corner to the other), areas (draw around), stamps (tree, tower, house, rocks, ship, mountain), text (the map's labels), the eraser (click a stroke), the hand to move, brush sizes; grid of squares or hexes with its size and what a square is; undo and redo (Ctrl+Z, Ctrl+Y), saving (Ctrl+S) when chosen. Drawn maps are viewed, pinned, placed and nested like uploaded ones (every view draws a map's picture, its drawing, or both). Drawing needs a pointer (mouse, pen, touch) — 2026-12-28
- [x] M6 **Scale, measuring and areas**: a map's `scale` (its unit, ft, m, mi or km, and how far its width is: independent of the picture's resolution), set in edit mode by clicking two points a known distance apart; a drawn map takes its scale from its grid when the grid says what a square is ("5 ft"); a scale bar in the viewer at a round length; Measure (for everyone, beside View as players): click along a route for its length and, from half a mile, its travel time at each 2024 pace (slow 2, normal 3, fast 4 mph; 18 / 24 / 30 miles a day), nearer in rounds of movement at a 30 ft speed, nothing saved; named areas (kingdoms, districts, faction territory): clicked around in edit mode, finished in the panel, named, coloured, DM only at first, listed beside the map; the player view keeps only shared areas — 2026-12-28
- [x] M7 **Maps in Play**: the mini map at the top of Play's right rail shows the party on the nearest map around their place on which it (or the place they are in) is marked, by a pin standing for it or its own map placed there, with the party's token; failing that, the place's own map. A place's pin moves the party there, an encounter's pin starts its fight (both through the action channel, so the scene and encounters panels do it as they always do, logged the same); Travel: click along the way from the token and end on a place's pin, pick a pace, and Travel there moves the clock by the time it takes (to the next 10 minutes), logs the trip and moves the party; the full map a click away. Prepare shows each planned scene's place on the maps it's pinned on — 2026-12-28
- [x] M8 **Maps for the players**: the player view's atlas shows only shared maps, pins, labels and areas (the published copy leaves the rest out), without editing, drawing or the players' preview; **Print** opens a sheet of the map fitted to the page (landscape or portrait by its shape) with its labels and areas, its pins numbered with a key below, and a scale bar. The players' version is the default; the DM's, with everything, is offered outside the player view — 2026-12-28

Later, each addable without reshaping data: battle maps with tokens for the combat tracker (grid, distances, spell areas), fog of war revealed as the party explores (for the player-facing screen, Phase 4), the party's journey drawn from the log, faction territory over time, curved labels, keyed dungeon rooms as child locations.

### Phase 4 — Worldbuilding
- Wiki-style pages with `@mentions`/links between entities
- NPC relationship map (graph view from entity links)
- Timelines/calendars (locations, factions and lore moved to Phase 1b; maps to Phase 3b)

### Phase 5 — Insights & platforms
- Statistics: player rolls, enemies defeated, damage dealt, sessions played, etc. (from the event log)
- Native desktop shell (Tauri or Electron)
- CLI install (`pipx`/`uvx`), auto-update
- LAN host mode; optional player editing
- Additional systems (e.g. Pathfinder 2e via ORC-licensed content)

---

## 11. Risks & open questions

| # | Risk / question | Mitigation / next step |
|---|---|---|
| R1 | Packaging Python + web UI on 3 OSes (code signing, macOS notarisation, antivirus false positives on PyInstaller exes) | Packaging spike in Phase 0. **Manual testing on Windows first**; CI builds macOS/Linux too, but they are untested until later. Code signing (#5) is deferred until Waystone is distributed widely (decision 2026-12-29): unsigned builds make SmartScreen warn, and the release notes say so |
| R2 | Getting SRD 5.2 into clean structured JSON from the official PDF is laborious | Pipeline driven by the PDF's own structure, with automatic cross-checks and a review report (ADR 0004). Spells, classes, subclasses, species, backgrounds and feats done (everything the character builder needs); the whole SRD 5.2.1 is extracted and cross-checked |
| R3 | 2024 rules complexity (choices, feature interactions) in the rules engine | Modifiers pipeline with strong tests; start with a vertical slice (one class end-to-end) |
| R4 | OneDrive sync conflicts / partial syncs | One file per entity, atomic writes, conflict detection UI |
| R5 | Players reading secrets from shared folders | Publish a separate stripped player folder (§6.4) |
| R6 | "Flashy" UI vs performance | Performance budget in CI; animation guidelines in design system |
| R7 | An app update loses or corrupts user data (bad migration, installer, downgrade) | §6.5 rules: snapshots before upgrades, library-wide read-only for newer formats, fixture corpus + upgrade tests in CI, release checklist |
| Q1 | Name "Waystone": check availability (GitHub, npm, PyPI, domains, existing TTRPG tools) and trademark conflicts | Before the GitHub repo goes public (#7) |
| Q2 | ~~Local port & browser~~ Decided: free local port, opens the default browser; the installed app runs from a tray icon with a single instance per user | ADR 0001 |
| Q3 | ~~Visual direction~~ Decided: **Arcane Night** (dark only for now) | docs/design/README.md |
| Q4 | Which test locale to ship with first (e.g. Hungarian) | #12 |

---

## 12. Decision log

| Date | Decision |
|---|---|
| 2026-12-26 | Project name/folder: **Waystone** (`D:\Work\Waystone`). GitHub (personal account) to be configured later. |
| 2026-12-26 | License: **AGPL-3.0**. |
| 2026-12-26 | Rules: **D&D 2024 (SRD 5.2) first**, designed to support 2014 (SRD 5.1) too. Own character sheets; homebrew for non-SRD content. |
| 2026-12-26 | **System-agnostic core** with system plug-ins; only D&D tested in phase 1. |
| 2026-12-26 | Architecture: **React SPA + thin Python (FastAPI) local server**, packaged as single installer; Electron/Tauri shell possible later. |
| 2026-12-26 | Storage: **JSON files, one per entity**, in a library folder (local or OneDrive). |
| 2026-12-26 | **Multi-platform** (Windows, macOS, Linux) from the start. |
| 2026-12-26 | Frontend: **TypeScript + Vite + React**; custom, "flashy" UI; performance is a hard requirement. |
| 2026-12-26 | Sharing: MVP = DM edits, players read-only via OneDrive with DM-controlled visibility; last-save-wins (with warning) if player editing is added. LAN hosting out of scope for now. |
| 2026-12-26 | MVP characters: **full step-by-step builder**; NPCs/monsters get light sheets, extensible later. |
| 2026-12-26 | **i18n from day one.** |
| 2026-12-26 | Player sharing via **"Publish player view"** to a separate, stripped player folder. |
| 2026-12-26 | Rules content is extracted from the **official SRD 5.2 PDF** only; no community datasets. |
| 2026-12-26 | Multi-platform builds, but **manual testing on Windows first**. |
| 2026-12-26 | **Event log from day one** (rolls, level-ups, combat results) to enable statistics later. |
| 2026-12-26 | Stack confirmed: Radix + Tailwind (own design system), i18next, pnpm + uv, JSON Schema as source of truth. |
| 2026-12-26 | Validation straight from JSON Schema on both sides (Ajv in the UI, `jsonschema` in the server) instead of generating Zod/Pydantic models (ADR 0003). |
| 2026-12-26 | **User data must never be lost, corrupted or overwritten between app versions.** Release-blocking rules in §6.5 (snapshots before upgrades, library format version, fail-safe migrations, trash, fixture corpus + upgrade tests). |
| 2026-12-26 | Visual direction **Arcane Night** (chosen from 3 explored directions); dark only for now; rich but purposeful motion with "moments" for critical points; comfortable density with a compact toggle. |
| 2026-12-27 | SRD content is built by a reproducible pipeline from the hash-pinned official PDF. Inconsistencies inside the PDF are recorded as reviewed errata; the spell's own description wins over the class lists (ADR 0004). |
| 2026-12-27 | Compendium search runs on the main thread: 1,467 entries are searched in about 0.5 ms (measured with Node 24). The Web Worker (§8.2) comes when library entities join the index. Rules text is Markdown, rendered by our own small renderer to React elements (no HTML injection). |
| 2026-12-27 | **Campaign details are prioritised** over the macOS/Linux installers (Phase 1b): locations, factions and lore belong to the world, quests to a campaign; structured fields plus Markdown; rewards are recorded as possible rewards only; maps later. |
| 2026-12-27 | Windows installer built with **Inno Setup** (per-user by default, no admin) instead of WiX/MSI, because WiX 6+ requires accepting an extra EULA. |
| 2026-12-28 | **Maps are pulled forward** from Phase 4 into Phase 3b: an atlas of placed, nested maps (region › city › building) that zooms through its levels; maps are uploaded or drawn in a simple built-in tool, a location can have several (floors, versions); battle maps with tokens come later. Delivered as M1–M8. |
| 2026-12-29 | **Name check (#7) and code signing (#5) are no longer release blockers**: Waystone is a free tool that won't be hosted or distributed widely for a long time. Both stay open, to revisit before that. |

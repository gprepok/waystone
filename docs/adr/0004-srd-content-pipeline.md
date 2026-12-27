# ADR 0004 — SRD content is built reproducibly from the official PDF

- **Status:** Accepted
- **Date:** 2026-12-27

## Context
Rules content must come from the official SRD (decision 2026-12-26), not community datasets that may differ from it. The SRD is published as a PDF. Hand-copying hundreds of entries would be slow and error-prone, and impossible to re-check when a new SRD version is released.

## Decision
- `tools/srd-pipeline` (Python, PyMuPDF) builds a **content pack** from the official PDF: `srd-pipeline build`.
- `content/<pack>/source.json` pins the official download URL and the PDF's **SHA-256**. The pipeline downloads it if missing and refuses to build from any other file. The PDF itself is not committed.
- Parsing is driven by the PDF's own structure: bookmarks locate chapters, font and size identify headings, labels and tables, and text baselines group lines. Markdown keeps the meaning of the typography: *italics* name spells, ***bold italics*** label sub-effects, tables stay tables.
- **Every entry keeps its printed text.** Structured fields (level, ritual, concentration, range in feet, material cost…) are derived beside it, never instead of it. Each entry records its source page.
- **Verification against the same PDF.** Every spell description is cross-checked against the eight class spell-list tables (level, school, ritual, concentration, classes), validated against the shared JSON Schema, and scanned for broken paragraphs in tests.
- **Reviewed decisions live in files, not code:**
  - `overrides/hyphenation.json` holds line-end hyphens that can't be resolved from the document itself.
  - `overrides/errata.json` holds inconsistencies inside the official PDF, each with its decision. The default is to keep the spell's own description as printed.
  - New unresolved cases fail the build, and stale override entries fail it too.
- The generated pack (`pack.json`, `spells.json`) and a human-readable `REVIEW.md` are committed. CI rebuilds from the PDF (`--check`) and fails if the committed output differs, so the pack can't be hand-edited by accident.
- Pack content files are one JSON array per content type (read-only reference data; fast to load). User homebrew stays one document per file (ADR 0002).

## Addendum (2026-12-27): classes, origins and feats
- **Full-width tables:** class level tables span both columns. The layout layer merges a table's two halves when both columns have header rows (9.25 pt) at the same baseline, and places it where its title is.
- **Tables are read by column anchors** from the bottom header row. Upper header rows complete names ("Proficiency" over "Bonus") or form groups ("Spell Slots per Spell Level"). Text cells belong to the rightmost column starting at or before them. Key/value tables ("Core Barbarian Traits") use the same reader without header rows.
- **An outline built from heading sizes** (26/18/14/12 pt) splits chapters into entries. Wrapped headings are joined.
- **Sidebars and tables that interrupt an unfinished sentence** are placed after that paragraph, because they float on the page.
- **Cross-checks:** each class's level table against its feature descriptions (names per level, subclass levels, proficiency bonus), and each background's feat against the Origin feats.
- **Subclasses are a separate kind** (`dnd5e.subclass`, linked by class key), so homebrew subclasses can extend existing classes.

## Addendum (2026-12-27): monsters
- Stat blocks are checked for **arithmetic consistency** against the Monsters chapter's own tables. Checked: proficiency bonus by CR, XP by CR, and Hit Die by size. Derived checks: ability modifiers, saves (modifier or + PB), HP average and Con bonus, initiative bonus and score, skill bonuses (+ PB or Expertise), passive Perception, attack bonuses (an ability modifier + PB) and damage averages.
- Inconsistencies are reviewed in `overrides/errata.json` like the spell conflicts. Printed values are never corrected. Typesetting slips that only hinder extraction (an un-italicised "Hit:") are tolerated in a copy used for parsing and reported in REVIEW.md.
- Stat blocks inside spells (summoned creatures) are parsed by the same code and attached to the spell (`statBlocks`). They're not arithmetic-checked, because their values depend on the caster.

## Consequences
- A new SRD release means: update `source.json` (URL and hash), run the build, and review `REVIEW.md`.
- The official German, Spanish, French and Italian SRD 5.2.1 PDFs could feed localised packs through the same pipeline (fonts and labels permitting).
- PyMuPDF is AGPL-3.0, compatible with Waystone's license. It's a build-time tool only and is not shipped in the app.

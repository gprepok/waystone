# ADR 0007 — Mentions are links inside the Markdown text

- **Status:** Accepted
- **Date:** 2026-12-27

## Context
Campaign notes are full of names: who gave the quest, where the cult meets, which legend explains the ruins. The DM should be able to link those names to their pages while writing, and every page should show what refers to it (PLANNING.md Phase 1b). The links must survive renames, stay readable in the raw JSON (libraries are plain files in OneDrive), and keep secrets out of the player view.

## Decision
- **A mention is written into the Markdown text** as `@[Label](kind:id)`, e.g. `@[Captain Vex](npc:01ARYZ6S41041061050R3GG28A)`. `kind` is one of `world`, `campaign`, `location`, `npc`, `faction`, `lore`, `quest`, `character`; `id` is the document's ULID.
- **The id is what counts.** Pages render the target's *current* name, so renames need no rewriting. The label is the fallback: a mention of something deleted shows its label, struck through, without a link.
- **Typing `@`** in any Markdown text box (descriptions, goals, DM notes, character stories) suggests matching entries from the open library, best match first; arrow keys, Enter/Tab and Escape work as in any list box.
- **Backlinks are computed, not stored.** "Mentioned in" on each page lists the documents whose text contains `(kind:id)`. Nothing has to be kept in sync, and edits made by hand or on another device count too.
- **The library's entities load once for the app** (`EntitiesProvider`), shared by mentions, backlinks and the command palette.
- **Player view:** a mention of a document that isn't published becomes its plain label (ADR 0006), so names the DM wrote stay readable but nothing links to, or identifies, what is hidden.

## Consequences
- Mentions are ordinary text: other Markdown tools show `@[Captain Vex](npc:…)`, which still reads well.
- Backlinks scan the loaded documents on each change; this is instant for campaign-sized libraries. A search index in a Web Worker (PLANNING.md §8.2) can take over when libraries grow large, without changing the format.
- The same links later feed the relationship map (Phase 4).

# ADR 0006 — Players get a published copy, never the DM's folder

- **Status:** Accepted
- **Date:** 2026-12-27

## Context
The DM decides what players may see (PLANNING.md §6.4). Libraries are plain JSON files, often shared through OneDrive, so a "hidden" flag that only the UI respects protects nothing: a player with access to the DM's folder can read every secret in a text editor.

## Decision
- **Publish player view** writes a separate library into a folder the DM chooses (for example one shared read-only with the players). Players open that folder in Waystone.
- **What is published:** documents marked `visibility: "players"` whose parents are visible too (a world, its campaigns, their characters, the world's NPCs), plus the players (real people) of visible campaigns. A visible campaign in a hidden world stays hidden.
- **What is stripped:** `dmNotes` everywhere, links marked DM-only, and NPC stat blocks and their monster source (players meet Captain Vex, not her Hit Points). Event logs, the trash and conflict copies are never published.
- **Where it may write:** only an empty folder, or a library whose `library.json` carries `playerView.sourceId` equal to this library's id. Never the DM library itself, a folder inside it, or a folder containing it. Anything else is refused (`publish_refused`) without writing.
- **Republishing** rewrites only documents that changed (so sync tools don't re-upload everything) and removes those no longer shared. The player view is always regenerable from the DM library, so it is the one place where removal skips the trash.
- **The player view opens read-only** (`readOnly: "player_view"`), and `playerView` is a server-owned field of `library.json`, so it can't be edited away. A player view can't publish.
- **The folder is remembered per device** (app settings, keyed by library id), not in the library: the same OneDrive folder has a different path on each computer.
- **Characters default to visible**, because they belong to players; worlds, campaigns and NPCs default to DM-only.

## Consequences
- Secrets never reach the player folder, whatever app or editor the players use.
- Publishing is a manual button for now; auto-publish after saves, per-player visibility ("only Alice knows this") and section-level overrides can follow without changing the format.
- Players' own edits (e.g. to their character) need a separate, conflict-aware flow later; the player view stays read-only.

# ADR 0002 — File storage: JSON documents with content revisions

- **Status:** Accepted
- **Date:** 2026-12-26

## Context
Libraries live in plain folders, often synced by OneDrive or similar tools. Edits can come from the app or from another device via sync. "Last save wins" is acceptable, but the user must be warned first, and data must never be silently lost or corrupted.

## Decision
- **One JSON file per document.** Each document has `kind` and `schemaVersion`. Paths are library-relative, use `/`, and are restricted to characters that are safe on every OS and sync tool.
- **Revision = content hash** (SHA-256, 16 hex chars), not mtime, because sync tools touch mtimes without changing content.
- **Optimistic concurrency.** Every write states the revision it replaces (`null` = create, `"*"` = overwrite). A mismatch returns `412 revision_conflict` with the current revision, so the UI can warn and then overwrite on request.
- **Atomic writes:** temp file in the same folder → fsync → rename, retried briefly on Windows `PermissionError` (sync/antivirus locks).
- **Migrations** run in memory on read. Documents are rewritten in the new format on their next save. Documents from a *newer* app version are returned read-only and never overwritten.
- **Event log:** append-only JSONL in `<stream>/events/YYYY-MM.jsonl` with ULID ids. Partial lines are skipped on read.
- **Change notifications:** a `watchfiles` watcher publishes changes over Server-Sent Events (`/api/changes`), including our own writes. The UI ignores events whose revision it already holds.
- **Conflict copies** from OneDrive, Dropbox, Google Drive and Syncthing are detected by name next to their original and listed at `/api/conflicts`. OneDrive's ambiguous `-<COMPUTERNAME>` suffix is only matched on names Waystone generates (ULIDs and fixed file names).
- `.waystone/` in a library is a regenerable cache and is never exposed through the documents API.

## Addendum (2026-12-26): library format version
- `library.json` carries `formatVersion` (library-wide data format) and `formatWrittenBy` (`appVersion`, `at`). These are set only when the library is created or upgraded, never on open, so opening doesn't cause sync churn or conflicts.
- An app writes only to libraries whose format matches `LIBRARY_FORMAT_VERSION` exactly. A newer format, or a `library.json` with a newer schema, opens fully read-only (`newer_format`): no document writes or deletes, no events. An older format opens read-only (`upgrade_required`) until the DM chooses **Back up and upgrade**, which snapshots the whole library to a local folder first (PLANNING.md §6.5 rule 3, `storage/snapshots.py`).
- `kind`, `app`, `id`, `createdAt`, `formatVersion` and `formatWrittenBy` are owned by the server. UI writes to `library.json` can rename it but not change them, and `library.json` can't be deleted through the API.
- Bump `LIBRARY_FORMAT_VERSION` whenever any document `schemaVersion` or the folder layout changes.

## Addendum (2026-12-27): trash

Deleting never removes data (PLANNING.md §6.5 rule 8). `POST /api/trash` (and `DELETE /api/docs/...`) moves a document, or with `folder` the folder that contains it, into `.trash/<item id>/files/`, next to an `item.json` that records where it came from, its name and kind, and when. Deleting a world therefore takes its campaigns, notes and event logs along, as one item.

- The delete names the revision it removes, like a save, so nothing the user hasn't seen is deleted.
- `item.json` is written before the move. An interrupted delete leaves an item without content, which is hidden; it never leaves content without a description.
- Restore puts the item back only if nothing new exists at the original place (`restore_conflict` otherwise).
- Items are deleted for good only by an explicit request (`DELETE /api/trash/<id>`, `DELETE /api/trash`).
- `.trash/` is inside the library, so it syncs: a delete on one device can be undone on another. Like `.waystone/`, it is never listed or watched as documents. A folder move is one rename, which file watchers report only for the folder, so the server announces every moved document on the change stream itself, plus a `trash-changed` event.

## Consequences
- Listing documents does not hash files, so it stays fast. Revisions come from reads.
- Deleting uses the same revision check, so a delete can't remove a version the user hasn't seen.
- The UI depends only on the `StorageAdapter` interface (`apps/web/src/storage`), so the server can be replaced later.
- Windows path length (2026-12-27, #13): libraries often sit deep inside OneDrive folders, and world/campaign folders nest. All storage I/O therefore uses Windows' extended-length path form, so paths over the 260-character MAX_PATH limit work without the system-wide long-path setting. Folder slugs are capped at 24 characters and temp files use a short random suffix, so paths stay readable in Explorer and sync tools. Unexpected file-system errors are returned as JSON `storage_error` responses rather than a bare 500.

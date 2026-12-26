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

## Consequences
- Listing documents does not hash files, so it stays fast. Revisions come from reads.
- Deleting uses the same revision check, so a delete can't remove a version the user hasn't seen.
- The UI depends only on the `StorageAdapter` interface (`apps/web/src/storage`), so the server can be replaced later.

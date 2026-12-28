import { type BaseDocument, StorageError, type StoredDocument, storage } from "../storage";
import { announceWrite } from "./collection";
import { type Changes, applyChanges, overlappingChanges } from "./merge";

export type SaveResult<T extends BaseDocument> =
  | { status: "saved"; rev: string }
  /** Someone else changed the same fields since editing started; the user must choose. */
  | { status: "conflict"; latest: StoredDocument<T>; fields: string[] }
  /** The document was deleted elsewhere while it was being edited. */
  | { status: "deleted" };

/**
 * Save `changes` made to `base` (the version the user started editing). The write names the
 * revision it replaces (PLANNING.md §6.5 rule 7). If the file changed meanwhile:
 * - only other fields changed: re-apply our changes on top of the latest version (nothing is lost);
 * - the same fields changed: report a conflict instead of overwriting edits the user hasn't seen.
 */
export async function saveChanges<T extends BaseDocument>(
  base: StoredDocument<T>,
  changes: Changes<T>,
): Promise<SaveResult<T>> {
  let target = base;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const data = applyChanges(target.data, changes);
      const rev = await storage.writeDocument(base.path, data, target.rev);
      // What was written is what's on disk now: show it without reading it back.
      announceWrite(base.path, { ...target, data, rev, migrated: false } as StoredDocument);
      return { status: "saved", rev };
    } catch (err) {
      if (!(err instanceof StorageError && err.code === "revision_conflict")) throw err;
    }
    let latest: StoredDocument<T>;
    try {
      latest = await storage.readDocument<T>(base.path);
    } catch (err) {
      if (err instanceof StorageError && err.code === "not_found") return { status: "deleted" };
      throw err;
    }
    const fields = overlappingChanges(target.data, latest.data, changes);
    if (fields.length > 0) return { status: "conflict", latest, fields };
    target = latest;
  }
  throw new StorageError("revision_conflict", "The document keeps changing; try again.");
}

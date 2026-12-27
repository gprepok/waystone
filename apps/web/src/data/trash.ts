import { useCallback, useEffect, useState } from "react";
import { useLibrary } from "../library";
import { StorageError, type StoredDocument, type TrashItem, storage } from "../storage";

export type TrashState =
  | { status: "loading" }
  | { status: "ready"; items: TrashItem[] }
  | { status: "error"; error: StorageError };

/** The library's trash, newest first; refreshes when anything is deleted, restored or purged. */
export function useTrash(): TrashState & { refresh: () => void } {
  const { state: library } = useLibrary();
  const libraryId = library.status === "open" ? library.library.id : null;
  const [state, setState] = useState<TrashState>({ status: "loading" });
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!libraryId) return;
    let cancelled = false;
    storage.listTrash().then(
      (items) => !cancelled && setState({ status: "ready", items }),
      (err: unknown) =>
        !cancelled &&
        setState({
          status: "error",
          error: err instanceof StorageError ? err : new StorageError("storage_error", String(err)),
        }),
    );
    return () => {
      cancelled = true;
    };
  }, [libraryId, version]);

  useEffect(() => storage.subscribe((e) => e.type === "trash-changed" && refresh()), [refresh]);

  return { ...state, refresh };
}

/**
 * Delete a world or campaign: its whole folder goes to the trash. Refused (revision_conflict)
 * if the document changed since it was loaded, so nothing the user hasn't seen is deleted.
 */
export function trashFolderOf(doc: StoredDocument): Promise<TrashItem> {
  return storage.trashDocument(doc.path, doc.rev, { folder: true });
}

import { useEffect, useState } from "react";
import { useLibrary } from "../library";
import { type BaseDocument, StorageError, type StoredDocument, storage } from "../storage";

/** Saves made by this window: reloaded at once instead of waiting for the file watcher. */
const localWrites = new Set<(path: string) => void>();

export function announceWrite(path: string): void {
  for (const listener of localWrites) listener(path);
}

export type CollectionState<T extends BaseDocument> =
  | { status: "loading" }
  | { status: "ready"; docs: StoredDocument<T>[] }
  | { status: "error"; error: StorageError };

/**
 * All documents of one `kind` whose path matches `pattern`, kept up to date from the server's
 * change stream (edits in another window, on another device via OneDrive, or by hand).
 */
export function useCollection<T extends BaseDocument>(
  prefix: string,
  pattern: RegExp,
  kind: T["kind"],
): CollectionState<T> {
  const { state: library } = useLibrary();
  const libraryId = library.status === "open" ? library.library.id : null;
  const [state, setState] = useState<CollectionState<T>>({ status: "loading" });
  const source = pattern.source;

  useEffect(() => {
    if (!libraryId) return;
    const matches = new RegExp(source);
    let cancelled = false;
    let ready = false;
    const docs = new Map<string, StoredDocument<T>>();
    const publish = () => {
      if (!cancelled && ready) setState({ status: "ready", docs: [...docs.values()] });
    };
    const load = async (path: string) => {
      try {
        const doc = await storage.readDocument<T>(path);
        if (doc.data.kind === kind) docs.set(path, doc);
        else docs.delete(path);
      } catch (err) {
        docs.delete(path);
        // A broken or half-synced file must not take the whole list down.
        if (!(err instanceof StorageError && err.code === "not_found")) console.warn(path, err);
      }
    };

    setState({ status: "loading" });
    // Subscribe first so nothing that changes during the initial load is missed.
    const unsubscribe = storage.subscribe((event) => {
      if (event.type === "deleted" && docs.delete(event.path)) publish();
      if ((event.type === "added" || event.type === "modified") && matches.test(event.path)) {
        if (docs.get(event.path)?.rev === event.rev) return;
        void load(event.path).then(publish);
      }
    });
    const onLocalWrite = (path: string) => {
      if (matches.test(path)) void load(path).then(publish);
    };
    localWrites.add(onLocalWrite);
    storage
      .listDocuments(prefix)
      .then((list) => Promise.all(list.filter((d) => matches.test(d.path)).map((d) => load(d.path))))
      .then(() => {
        ready = true;
        publish();
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setState({
            status: "error",
            error: err instanceof StorageError ? err : new StorageError("storage_error", String(err)),
          });
      });
    return () => {
      cancelled = true;
      unsubscribe();
      localWrites.delete(onLocalWrite);
    };
  }, [libraryId, prefix, source, kind]);

  return state;
}

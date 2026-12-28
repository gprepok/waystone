import { useEffect, useState } from "react";
import { useLibrary } from "../library";
import { type BaseDocument, StorageError, type StoredDocument, storage } from "../storage";

/** Saves made by this window: shown at once instead of waiting for the file watcher. */
const localWrites = new Set<(path: string, saved?: StoredDocument) => void>();

/** A document this window just wrote: `saved` (when known) shows as is, otherwise it's read again. */
export function announceWrite(path: string, saved?: StoredDocument): void {
  for (const listener of localWrites) listener(path, saved);
}

export type CollectionState<T extends BaseDocument> =
  | { status: "loading" }
  | { status: "ready"; docs: StoredDocument<T>[] }
  | { status: "error"; error: StorageError };

/**
 * The same request already on its way, for a page's first load: dozens of panels list the same
 * folders and read the same documents at once, and a browser sends only a few requests at a time.
 * Only while in flight; a reload after a change always asks afresh.
 */
const inFlight = new Map<string, Promise<unknown>>();

/** Close every collection and forget requests on their way (tests: the next test has another server). */
export function clearCollections(): void {
  for (const entry of [...collections.values()]) entry.stop();
  inFlight.clear();
}
function shared<T>(key: string, load: () => Promise<T>): Promise<T> {
  let promise = inFlight.get(key) as Promise<T> | undefined;
  if (!promise) {
    promise = load().finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
  }
  return promise;
}

/** One collection, shared by every hook asking for the same documents. */
interface Shared {
  state: CollectionState<BaseDocument>;
  listeners: Set<(state: CollectionState<BaseDocument>) => void>;
  stop: () => void;
  /** Closing soon: nobody is using it. */
  closing?: ReturnType<typeof setTimeout>;
}
const collections = new Map<string, Shared>();

/**
 * How long a collection stays open after its last user leaves: the next page (often wanting the
 * same documents) carries on with it instead of starting over from loading.
 */
const LINGER_MS = 5000;

function open(key: string, libraryId: string, prefix: string, source: string, kind: string): Shared {
  const entry: Shared = { state: { status: "loading" }, listeners: new Set(), stop: () => {} };
  const set = (state: CollectionState<BaseDocument>) => {
    entry.state = state;
    for (const l of [...entry.listeners]) l(state);
  };
  const matches = new RegExp(source);
  let cancelled = false;
  let ready = false;
  const docs = new Map<string, StoredDocument>();
  const publish = () => {
    if (!cancelled && ready) set({ status: "ready", docs: [...docs.values()] });
  };
  // Reads of one document can finish out of order (a save brings both its own reload and the
  // watcher's): only the latest one started counts, so an older copy never replaces a newer one.
  const latest = new Map<string, number>();
  let reads = 0;
  const load = async (path: string, first = false) => {
    const read = ++reads;
    latest.set(path, read);
    try {
      const doc = first ? await shared(`${libraryId} read ${path}`, () => storage.readDocument(path)) : await storage.readDocument(path);
      if (latest.get(path) !== read) return;
      if (doc.data.kind === kind) docs.set(path, doc);
      else docs.delete(path);
    } catch (err) {
      if (latest.get(path) !== read) return;
      docs.delete(path);
      // A broken or half-synced file must not take the whole list down.
      if (!(err instanceof StorageError && err.code === "not_found")) console.warn(path, err);
    }
  };

  // Subscribe first so nothing that changes during the initial load is missed.
  const unsubscribe = storage.subscribe((event) => {
    if (event.type === "deleted" && docs.delete(event.path)) publish();
    if ((event.type === "added" || event.type === "modified") && matches.test(event.path)) {
      if (docs.get(event.path)?.rev === event.rev) return;
      void load(event.path).then(publish);
    }
  });
  const onLocalWrite = (path: string, saved?: StoredDocument) => {
    if (!matches.test(path)) return;
    if (!saved) return void load(path).then(publish);
    latest.set(path, ++reads); // reads already on their way are older than this
    if (saved.data.kind === kind) docs.set(path, saved);
    else docs.delete(path);
    publish();
  };
  localWrites.add(onLocalWrite);
  shared(`${libraryId} list ${prefix}`, () => storage.listDocuments(prefix))
    .then((list) => Promise.all(list.filter((d) => matches.test(d.path)).map((d) => load(d.path, true))))
    .then(() => {
      ready = true;
      publish();
    })
    .catch((err: unknown) => {
      if (!cancelled) set({ status: "error", error: err instanceof StorageError ? err : new StorageError("storage_error", String(err)) });
    });
  entry.stop = () => {
    clearTimeout(entry.closing);
    cancelled = true;
    unsubscribe();
    localWrites.delete(onLocalWrite);
    collections.delete(key);
  };
  collections.set(key, entry);
  return entry;
}

/**
 * All documents of one `kind` whose path matches `pattern`, kept up to date from the server's
 * change stream (edits in another window, on another device via OneDrive, or by hand). Every
 * hook asking for the same documents shares one copy, loaded once.
 */
export function useCollection<T extends BaseDocument>(
  prefix: string,
  pattern: RegExp,
  kind: T["kind"],
): CollectionState<T> {
  const { state: library } = useLibrary();
  const libraryId = library.status === "open" ? library.library.id : null;
  const key = libraryId ? JSON.stringify([libraryId, prefix, pattern.source, kind]) : null;
  const [state, setState] = useState<CollectionState<T>>(() => (key && (collections.get(key)?.state as CollectionState<T>)) || { status: "loading" });

  useEffect(() => {
    if (!key) return;
    const [library, prefixOf, source] = JSON.parse(key) as string[];
    const entry = collections.get(key) ?? open(key, library!, prefixOf!, source!, kind);
    clearTimeout(entry.closing);
    const listener = (next: CollectionState<BaseDocument>) => setState(next as CollectionState<T>);
    entry.listeners.add(listener);
    listener(entry.state);
    return () => {
      entry.listeners.delete(listener);
      // The last one out closes it, a little later.
      if (!entry.listeners.size) entry.closing = setTimeout(entry.stop, LINGER_MS);
    };
  }, [key, kind]);

  return state;
}

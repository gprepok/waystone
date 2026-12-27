import { useEffect, useState } from "react";

/**
 * Read-only rules content (PLANNING.md §6.1) from the local server: the packs, a small search
 * index of every entry, and whole kinds (all spells, all monsters...) loaded on first use.
 * Everything is cached for the session; packs only change when the app is updated.
 */

export interface PackInfo {
  id: string;
  name: string;
  license?: string;
  licenseUrl?: string;
  attribution?: string;
  source?: { title?: string; version?: string; publisher?: string; url?: string };
  /** Entry count per kind, e.g. { spells: 339 }. */
  kinds: Record<string, number>;
}

/** One entry in the search index: key, kind (file stem), name and a few filterable facets. */
export interface IndexEntry {
  key: string;
  kind: string;
  name: string;
  pack: string;
  [facet: string]: unknown;
}

export interface ContentEntry {
  kind: string;
  key: string;
  name: string;
  source?: { pack?: string; page?: number };
  [field: string]: unknown;
}

export type Loaded<T> = { status: "loading" } | { status: "ready"; value: T } | { status: "error"; error: Error };

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

const cache = new Map<string, Promise<unknown>>();

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  let promise = cache.get(key) as Promise<T> | undefined;
  if (!promise) {
    promise = load();
    promise.catch(() => cache.delete(key)); // retry next time
    cache.set(key, promise);
  }
  return promise;
}

/** Forget everything loaded (tests). */
export function clearContentCache(): void {
  cache.clear();
}

export const loadPacks = () => cached("packs", () => getJson<PackInfo[]>("/api/packs"));

/** The index of every pack, merged. */
export const loadIndex = () =>
  cached("index", async () => {
    const packs = await loadPacks();
    const lists = await Promise.all(
      packs.map(async (p) =>
        (await getJson<Omit<IndexEntry, "pack">[]>(`/api/packs/${encodeURIComponent(p.id)}/index`)).map(
          (e) => ({ ...e, pack: p.id }) as IndexEntry,
        ),
      ),
    );
    return lists.flat();
  });

/** All entries of one kind (e.g. "spells") from every pack that has it, by URL slug. */
export const loadKind = (kind: string) =>
  cached(`kind:${kind}`, async () => {
    const packs = (await loadPacks()).filter((p) => kind in p.kinds);
    const lists = await Promise.all(
      packs.map((p) =>
        getJson<ContentEntry[]>(`/api/packs/${encodeURIComponent(p.id)}/kinds/${encodeURIComponent(kind)}`),
      ),
    );
    return new Map(lists.flat().map((e) => [entrySlug(e.key), e]));
  });

/** "srd-5.2:spell:fireball" -> "fireball" (unique within a kind). */
export function entrySlug(key: string): string {
  return key.slice(key.lastIndexOf(":") + 1);
}

export function useLoaded<T>(load: () => Promise<T>, deps: unknown[]): Loaded<T> {
  const [state, setState] = useState<Loaded<T>>({ status: "loading" });
  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    load().then(
      (value) => !cancelled && setState({ status: "ready", value }),
      (error: unknown) =>
        !cancelled && setState({ status: "error", error: error instanceof Error ? error : new Error(String(error)) }),
    );
    return () => {
      cancelled = true;
    };
  }, deps); // the caller's deps
  return state;
}

export const usePacks = () => useLoaded(loadPacks, []);
export const useIndex = () => useLoaded(loadIndex, []);
export const useKind = (kind: string) => useLoaded(() => loadKind(kind), [kind]);

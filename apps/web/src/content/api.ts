import { useEffect, useMemo, useState } from "react";
import { HOMEBREW_PACK, type Homebrew, allEntries, useHomebrew } from "../data/homebrew";

/**
 * Read-only rules content (PLANNING.md §6.1) from the local server: the packs, a small search
 * index of every entry, and whole kinds (all spells, all monsters...) loaded on first use.
 * Everything is cached for the session; packs only change when the app is updated. The library's
 * homebrew (ADR 0008) is merged in by the hooks, and stays live as it is edited.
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

/** The library's homebrew entries, by kind (file stem, e.g. "species"). */
export function homebrewEntries(homebrew: Homebrew): { kind: string; entry: ContentEntry }[] {
  return allEntries(homebrew).map(({ kind, stored }) => ({ kind, entry: stored.data as ContentEntry }));
}

const at = (value: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), value);

/** The facets the server's index keeps (packs.py `_FACETS`), for homebrew entries. */
const FACETS: Record<string, (e: ContentEntry) => Record<string, unknown>> = {
  classes: (e) => ({ hitDie: at(e, "coreTraits", "hitPointDie", "die") }),
  subclasses: (e) => ({ class: e.class, tagline: e.tagline }),
  species: (e) => ({ creatureType: e.creatureType }),
  feats: (e) => ({ category: e.category }),
  spells: (e) => ({ level: e.level, school: e.school, classes: e.classes, ritual: at(e, "castingTime", "ritual"), concentration: at(e, "duration", "concentration") }),
  equipment: (e) => ({ category: e.category, subcategory: at(e, "weapon", "category") ?? at(e, "armor", "category"), cost: at(e, "cost", "text") }),
  "magic-items": (e) => ({ category: e.category, rarity: e.rarityText, attunement: at(e, "attunement", "required") }),
  monsters: (e) => ({ cr: at(e, "challenge", "rating"), type: at(e, "meta", "type"), sizes: at(e, "meta", "sizes"), group: e.group }),
};

/** Index entries for homebrew, with the same facets the server's index has. */
export function homebrewIndex(homebrew: Homebrew): IndexEntry[] {
  return homebrewEntries(homebrew).map(({ kind, entry }) => ({
    key: entry.key,
    kind,
    name: entry.name,
    pack: HOMEBREW_PACK,
    ...Object.fromEntries(
      Object.entries(FACETS[kind]?.(entry) ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length)),
    ),
  }));
}

const mapLoaded = <T, U>(loaded: Loaded<T>, f: (value: T) => U): Loaded<U> =>
  loaded.status === "ready" ? { status: "ready", value: f(loaded.value) } : loaded;

export function usePacks(): Loaded<PackInfo[]> {
  const packs = useLoaded(loadPacks, []);
  const homebrew = useHomebrew();
  return useMemo(
    () =>
      mapLoaded(packs, (list) => {
        const kinds: Record<string, number> = {};
        for (const { kind } of homebrewEntries(homebrew)) kinds[kind] = (kinds[kind] ?? 0) + 1;
        return Object.keys(kinds).length ? [...list, { id: HOMEBREW_PACK, name: "Homebrew", kinds }] : list;
      }),
    [packs, homebrew],
  );
}

export function useIndex(): Loaded<IndexEntry[]> {
  const index = useLoaded(loadIndex, []);
  const homebrew = useHomebrew();
  return useMemo(() => mapLoaded(index, (list) => [...list, ...homebrewIndex(homebrew)]), [index, homebrew]);
}

export function useKind(kind: string): Loaded<Map<string, ContentEntry>> {
  const entries = useLoaded(() => loadKind(kind), [kind]);
  const homebrew = useHomebrew();
  return useMemo(
    () =>
      mapLoaded(entries, (map) => {
        const own = homebrewEntries(homebrew).filter((h) => h.kind === kind);
        if (!own.length) return map;
        const merged = new Map(map);
        for (const { entry } of own) merged.set(entrySlug(entry.key), entry);
        return merged;
      }),
    [entries, homebrew, kind],
  );
}

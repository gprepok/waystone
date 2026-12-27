import type { IndexEntry } from "./api";

/** Lowercase, no accents or apostrophes: "Alchemist’s" and "alchemists" match. */
export function normalise(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** How well `name` matches `query` (both normalised); 0 = no match. */
export function score(name: string, query: string): number {
  if (!query) return 1;
  if (name === query) return 100;
  if (name.startsWith(query)) return 80;
  const words = name.split(" ");
  const tokens = query.split(" ");
  if (tokens.every((t) => words.some((w) => w.startsWith(t)))) return tokens.length > 1 ? 60 : 50;
  if (name.includes(query)) return 30;
  return 0;
}

export interface SearchIndex {
  entries: IndexEntry[];
  names: string[]; // normalised names, same order
}

export function buildSearchIndex(entries: IndexEntry[]): SearchIndex {
  return { entries, names: entries.map((e) => normalise(e.name)) };
}

/** Best matches first; ties go to the shorter, then alphabetically earlier name. */
export function search(index: SearchIndex, query: string, limit = Infinity): IndexEntry[] {
  const q = normalise(query);
  const hits: { entry: IndexEntry; score: number; name: string }[] = [];
  index.entries.forEach((entry, i) => {
    const name = index.names[i] ?? "";
    const s = score(name, q);
    if (s > 0) hits.push({ entry, score: s, name });
  });
  hits.sort((a, b) => b.score - a.score || a.name.length - b.name.length || a.name.localeCompare(b.name));
  return hits.slice(0, limit).map((h) => h.entry);
}

/** Challenge rating as a number, for sorting: "1/8" -> 0.125. */
export function crValue(cr: unknown): number {
  if (typeof cr !== "string") return -1;
  const [n, d] = cr.split("/");
  return d ? Number(n) / Number(d) : Number(n);
}

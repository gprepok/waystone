import type { ContentEntry } from "../content/api";

/** The real SRD 5.2.1 pack files, for tests (bundled by Vite, no file-system access needed). */
const files = import.meta.glob<{ default: unknown }>("../../../../content/srd-5.2/*.json", { eager: true });

const byName = new Map(Object.entries(files).map(([path, mod]) => [path.slice(path.lastIndexOf("/") + 1, -5), mod.default]));

export const packInfo = byName.get("pack") as Record<string, unknown>;

/** Kinds of entries (file stems), e.g. "spells". */
export const srdKinds = [...byName.keys()].filter((k) => k !== "pack" && k !== "source").sort();

export function srdEntries(kind: string): ContentEntry[] {
  return byName.get(kind) as ContentEntry[];
}

import type { Dnd5eSpecies } from "@waystone/schema";
import { type ReactNode, createContext, useContext, useMemo } from "react";
import { type StoredDocument, type TrashItem, storage } from "../storage";
import { announceWrite, useCollection } from "./collection";
import { nowTimestamp } from "./ids";

/**
 * The library's own rules content (ADR 0008): one homebrew pack, `packs/homebrew/`, shared by
 * every world in the library. Each entry is a document in the same format as the SRD pack's
 * entries, so the compendium, the builder and the rules engine treat both alike.
 */

export const HOMEBREW_PACK = "homebrew";
export const HOMEBREW_DIR = `packs/${HOMEBREW_PACK}`;

export type Species = Dnd5eSpecies & { [key: string]: unknown };
export type StoredSpecies = StoredDocument<Species>;

/** `packs/homebrew/species/<slug>.json`. */
export const SPECIES_FILE = /^packs\/homebrew\/species\/[a-z0-9-]+\.json$/;

export interface Homebrew {
  ready: boolean;
  species: StoredSpecies[];
}

const HomebrewContext = createContext<Homebrew>({ ready: false, species: [] });

/** Loads the homebrew once for the whole app; pages read it through `useHomebrew`. */
export function HomebrewProvider({ children }: { children: ReactNode }) {
  const species = useCollection<Species>(`${HOMEBREW_DIR}/species/`, SPECIES_FILE, "dnd5e.species");
  const value = useMemo<Homebrew>(
    () => ({
      ready: species.status === "ready",
      species: species.status === "ready" ? [...species.docs].sort((a, b) => a.data.name.localeCompare(b.data.name)) : [],
    }),
    [species],
  );
  return <HomebrewContext.Provider value={value}>{children}</HomebrewContext.Provider>;
}

export const useHomebrew = () => useContext(HomebrewContext);

/** "Moon Elf" -> "moon-elf". */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "species";
}

/**
 * A slug no other entry of the kind has, in any pack. The compendium's addresses and the rules
 * engine's lookups use it, so a homebrew "Elf" must not become the SRD's `elf`.
 */
export function uniqueSlug(name: string, taken: ReadonlySet<string>): string {
  const base = slugify(name);
  if (!taken.has(base)) return base;
  if (!taken.has(`${base}-homebrew`)) return `${base}-homebrew`;
  let n = 2;
  while (taken.has(`${base}-homebrew-${n}`)) n++;
  return `${base}-homebrew-${n}`;
}

export function blankSpecies(name: string, slug: string): Species {
  const now = nowTimestamp();
  return {
    kind: "dnd5e.species",
    schemaVersion: 1,
    key: `${HOMEBREW_PACK}:species:${slug}`,
    name,
    creatureType: "Humanoid",
    size: { text: "Medium", options: ["Medium"] },
    speed: { text: "30 feet", feet: 30 },
    traits: [],
    source: { pack: HOMEBREW_PACK },
    visibility: "dm", // DM-only until shared (decision 2026-12-27)
    createdAt: now,
    updatedAt: now,
  };
}

export async function createSpecies(data: Species): Promise<StoredSpecies> {
  const path = `${HOMEBREW_DIR}/species/${data.key.slice(data.key.lastIndexOf(":") + 1)}.json`;
  const rev = await storage.writeDocument(path, data, null);
  announceWrite(path);
  return { path, rev, data, migrated: false, readOnly: false };
}

export function trashSpecies(species: StoredSpecies): Promise<TrashItem> {
  return storage.trashDocument(species.path, species.rev);
}

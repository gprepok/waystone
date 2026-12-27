import type { Dnd5eBackground, Dnd5eClass, Dnd5eFeat, Dnd5eItem, Dnd5eMagicItem, Dnd5eMonster, Dnd5eSpecies, Dnd5eSpell, Dnd5eSubclass } from "@waystone/schema";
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

type Open<T> = T & { [key: string]: unknown };
export type Species = Open<Dnd5eSpecies>;
export type Spell = Open<Dnd5eSpell>;
export type Item = Open<Dnd5eItem>;
export type Monster = Open<Dnd5eMonster>;
export type MagicItem = Open<Dnd5eMagicItem>;
export type Feat = Open<Dnd5eFeat>;
export type Background = Open<Dnd5eBackground>;
export type Class = Open<Dnd5eClass>;
export type Subclass = Open<Dnd5eSubclass>;

/** Homebrew kinds, by the compendium's kind (the pack file stem, also the folder name). */
export interface HomebrewEntries {
  classes: Class;
  subclasses: Subclass;
  species: Species;
  backgrounds: Background;
  feats: Feat;
  spells: Spell;
  equipment: Item;
  "magic-items": MagicItem;
  monsters: Monster;
}
export type HomebrewKind = keyof HomebrewEntries;
export type HomebrewEntry = HomebrewEntries[HomebrewKind];
export type StoredEntry<K extends HomebrewKind = HomebrewKind> = StoredDocument<HomebrewEntries[K]>;
export type StoredSpecies = StoredEntry<"species">;

export const HOMEBREW_KINDS: HomebrewKind[] = ["classes", "subclasses", "species", "backgrounds", "feats", "spells", "equipment", "magic-items", "monsters"];

/** The document kind and the key's middle part of each homebrew kind. */
export const KIND_INFO: Record<HomebrewKind, { docKind: HomebrewEntry["kind"]; keyType: string }> = {
  classes: { docKind: "dnd5e.class", keyType: "class" },
  subclasses: { docKind: "dnd5e.subclass", keyType: "subclass" },
  species: { docKind: "dnd5e.species", keyType: "species" },
  backgrounds: { docKind: "dnd5e.background", keyType: "background" },
  feats: { docKind: "dnd5e.feat", keyType: "feat" },
  spells: { docKind: "dnd5e.spell", keyType: "spell" },
  equipment: { docKind: "dnd5e.item", keyType: "item" },
  "magic-items": { docKind: "dnd5e.magic-item", keyType: "magic-item" },
  monsters: { docKind: "dnd5e.monster", keyType: "monster" },
};

const fileOf = (kind: HomebrewKind) => new RegExp(`^packs/homebrew/${kind}/[a-z0-9-]+\\.json$`);

export type Homebrew = { ready: boolean } & { [K in HomebrewKind]: StoredEntry<K>[] };

const EMPTY: Homebrew = { ready: false, classes: [], subclasses: [], species: [], backgrounds: [], feats: [], spells: [], equipment: [], "magic-items": [], monsters: [] };
const HomebrewContext = createContext<Homebrew>(EMPTY);

function useKindCollection<K extends HomebrewKind>(kind: K) {
  return useCollection<HomebrewEntries[K]>(`${HOMEBREW_DIR}/${kind}/`, fileOf(kind), KIND_INFO[kind].docKind);
}

/** Loads the homebrew once for the whole app; pages read it through `useHomebrew`. */
export function HomebrewProvider({ children }: { children: ReactNode }) {
  const classes = useKindCollection("classes");
  const subclasses = useKindCollection("subclasses");
  const species = useKindCollection("species");
  const backgrounds = useKindCollection("backgrounds");
  const feats = useKindCollection("feats");
  const spells = useKindCollection("spells");
  const equipment = useKindCollection("equipment");
  const magicItems = useKindCollection("magic-items");
  const monsters = useKindCollection("monsters");
  const value = useMemo<Homebrew>(() => {
    const sorted = <T extends { data: { name: string } }>(state: { status: string; docs?: T[] }) =>
      state.status === "ready" && state.docs ? [...state.docs].sort((a, b) => a.data.name.localeCompare(b.data.name)) : [];
    const all = [classes, subclasses, species, backgrounds, feats, spells, equipment, magicItems, monsters];
    return {
      ready: all.every((s) => s.status === "ready"),
      classes: sorted(classes),
      subclasses: sorted(subclasses),
      species: sorted(species),
      backgrounds: sorted(backgrounds),
      feats: sorted(feats),
      spells: sorted(spells),
      equipment: sorted(equipment),
      "magic-items": sorted(magicItems),
      monsters: sorted(monsters),
    };
  }, [classes, subclasses, species, backgrounds, feats, spells, equipment, magicItems, monsters]);
  return <HomebrewContext.Provider value={value}>{children}</HomebrewContext.Provider>;
}

export const useHomebrew = () => useContext(HomebrewContext);

/** "Moon Elf" -> "moon-elf". */
export function slugify(name: string, fallback = "entry"): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback;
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

/** What every homebrew entry starts with. */
export function common<K extends HomebrewKind>(kind: K, name: string, slug: string) {
  const now = nowTimestamp();
  return {
    kind: KIND_INFO[kind].docKind,
    schemaVersion: 1 as const,
    key: `${HOMEBREW_PACK}:${KIND_INFO[kind].keyType}:${slug}`,
    name,
    source: { pack: HOMEBREW_PACK },
    visibility: "dm" as const, // DM-only until shared (decision 2026-12-27)
    createdAt: now,
    updatedAt: now,
  };
}

const ten = { score: 10, mod: 0, save: 0 };

/**
 * A new entry with sensible defaults, ready for its editor. (A class is made by the class editor's
 * own helpers, which need the rules engine: see `blankClass`.)
 */
export function blankEntry<K extends Exclude<HomebrewKind, "classes">>(kind: K, name: string, slug: string): HomebrewEntries[K] {
  const base = common(kind, name, slug);
  const entries: { [P in Exclude<HomebrewKind, "classes">]: () => HomebrewEntries[P] } = {
    subclasses: () => ({ ...base, kind: "dnd5e.subclass", class: "srd-5.2:class:fighter", features: [] }),
    species: () => ({
      ...base,
      kind: "dnd5e.species",
      creatureType: "Humanoid",
      size: { text: "Medium", options: ["Medium"] },
      speed: { text: "30 feet", feet: 30 },
      traits: [],
    }),
    backgrounds: () => ({
      ...base,
      kind: "dnd5e.background",
      abilityScores: ["Strength", "Dexterity", "Constitution"],
      feat: { text: "Alert", name: "Alert", key: "srd-5.2:feat:alert" },
      skills: ["Insight", "Perception"],
      equipment: { text: "50 GP", options: [{ id: "A", items: "50 GP" }] },
    }),
    feats: () => ({ ...base, kind: "dnd5e.feat", category: "Origin", repeatable: false }),
    spells: () => ({
      ...base,
      kind: "dnd5e.spell",
      level: 1,
      school: "Evocation",
      classes: [],
      castingTime: { text: "Action", ritual: false, unit: "action" },
      range: { text: "60 feet", kind: "distance", feet: 60 },
      components: { text: "V, S", verbal: true, somatic: true, material: null },
      duration: { text: "Instantaneous", concentration: false, unit: "instantaneous" },
    }),
    equipment: () => ({ ...base, kind: "dnd5e.item", category: "gear", cost: { text: "1 GP", cp: 100 }, weight: { text: "1 lb.", lb: 1 } }),
    "magic-items": () => ({
      ...base,
      kind: "dnd5e.magic-item",
      metaText: "Wondrous Item, Uncommon",
      category: "Wondrous Item",
      rarityText: "Uncommon",
      rarities: [{ rarity: "Uncommon" }],
      attunement: { required: false },
    }),
    monsters: () => ({
      ...base,
      kind: "dnd5e.monster",
      meta: { text: "Medium Humanoid, Neutral", sizes: ["Medium"], type: "Humanoid", alignment: "Neutral" },
      armorClass: { text: "12", value: 12 },
      initiative: { text: "+0 (10)", bonus: 0, score: 10 },
      hitPoints: { text: "9 (2d8)", average: 9, dice: 2, die: 8, bonus: 0 },
      speed: { text: "30 ft.", walk: 30 },
      abilities: { str: ten, dex: ten, con: ten, int: ten, wis: ten, cha: ten },
      senses: { text: "Passive Perception 10", passivePerception: 10 },
      challenge: { text: "1/4 (XP 50; PB +2)", rating: "1/4", xpText: "50", xp: 50, proficiencyBonus: 2 },
      actions: [],
    }),
  };
  return entries[kind]() as HomebrewEntries[K];
}

export const entryPath = (kind: HomebrewKind, key: string) => `${HOMEBREW_DIR}/${kind}/${key.slice(key.lastIndexOf(":") + 1)}.json`;

export async function createEntry<K extends HomebrewKind>(kind: K, data: HomebrewEntries[K]): Promise<StoredEntry<K>> {
  const path = entryPath(kind, data.key);
  const rev = await storage.writeDocument(path, data, null);
  announceWrite(path);
  return { path, rev, data, migrated: false, readOnly: false };
}

export function trashEntry(entry: StoredEntry): Promise<TrashItem> {
  return storage.trashDocument(entry.path, entry.rev);
}

/** Every homebrew entry, with its kind. */
export function allEntries(homebrew: Homebrew): { kind: HomebrewKind; stored: StoredEntry }[] {
  return HOMEBREW_KINDS.flatMap((kind) => (homebrew[kind] as StoredEntry[]).map((stored) => ({ kind, stored })));
}

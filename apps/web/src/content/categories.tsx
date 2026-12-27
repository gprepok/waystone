import type { TFunction } from "i18next";
import {
  Award,
  Backpack,
  Bomb,
  BookMarked,
  BookOpenText,
  Dna,
  Gem,
  GitBranch,
  ScrollText,
  Skull,
  Sparkles,
  Sword,
  Swords,
  Table,
} from "lucide-react";
import type { ReactNode } from "react";
import type { IndexEntry } from "./api";
import { crValue } from "./search";

/**
 * The compendium's categories, one per kind of pack entry (the pack's file stem), with how to
 * describe and filter their entries. Content text (names, schools, rarities...) stays English,
 * as in the SRD; only the app's own words are translated.
 */

export type CategoryGroup = "options" | "magic" | "equipment" | "creatures" | "rules";

export interface FilterOption {
  value: string;
  label: string;
}

export interface CategoryFilter {
  /** URL search parameter. */
  param: string;
  label: (t: TFunction) => string;
  options: (entries: IndexEntry[], t: TFunction) => FilterOption[];
  matches: (entry: IndexEntry, value: string) => boolean;
}

export interface Category {
  kind: string;
  group: CategoryGroup;
  icon: ReactNode;
  /** A short line under the entry's name in lists and search results. */
  subtitle: (entry: IndexEntry, t: TFunction, nameOf: (key: string) => string | undefined) => string;
  filters: CategoryFilter[];
  /** List order; by name unless given. */
  compare?: (a: IndexEntry, b: IndexEntry) => number;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const join = (...parts: unknown[]) => parts.filter((p) => typeof p === "string" && p).join(" · ");

/** Distinct values of a facet (or facet list), sorted. */
function distinct(entries: IndexEntry[], facet: string, sort?: (a: string, b: string) => number): FilterOption[] {
  const values = new Set<string>();
  for (const e of entries) {
    const v = e[facet];
    if (typeof v === "string" && v) values.add(v);
    for (const x of list(v)) values.add(x);
  }
  return [...values].sort(sort ?? ((a, b) => a.localeCompare(b))).map((v) => ({ value: v, label: v }));
}

function facetFilter(param: string, facet: string, label: (t: TFunction) => string, sort?: (a: string, b: string) => number): CategoryFilter {
  return {
    param,
    label,
    options: (entries) => distinct(entries, facet, sort),
    matches: (entry, value) => entry[facet] === value || list(entry[facet]).includes(value),
  };
}

export function spellLevel(level: unknown, t: TFunction): string {
  return level === 0 ? t("compendium.spells.cantrip") : t("compendium.spells.level", { level: Number(level) });
}

const byName = (a: IndexEntry, b: IndexEntry) => a.name.localeCompare(b.name);

export const CATEGORIES: Category[] = [
  {
    kind: "classes",
    group: "options",
    icon: <Swords />,
    subtitle: (e, t) => (e.hitDie ? t("compendium.classes.hitDie", { die: Number(e.hitDie) }) : ""),
    filters: [],
  },
  {
    kind: "subclasses",
    group: "options",
    icon: <GitBranch />,
    subtitle: (e, _t, nameOf) => join(nameOf(str(e.class)), e.tagline),
    filters: [],
  },
  { kind: "species", group: "options", icon: <Dna />, subtitle: (e) => str(e.creatureType), filters: [] },
  { kind: "backgrounds", group: "options", icon: <ScrollText />, subtitle: () => "", filters: [] },
  {
    kind: "feats",
    group: "options",
    icon: <Award />,
    subtitle: (e, t) => (e.category ? t("compendium.feats.category", { category: str(e.category) }) : ""),
    filters: [facetFilter("category", "category", (t) => t("compendium.filters.category"))],
  },
  {
    kind: "spells",
    group: "magic",
    icon: <Sparkles />,
    subtitle: (e, t) =>
      join(
        spellLevel(e.level, t),
        e.school,
        e.ritual ? t("compendium.spells.ritual") : "",
        e.concentration ? t("compendium.spells.concentration") : "",
      ),
    filters: [
      {
        param: "level",
        label: (t) => t("compendium.filters.level"),
        options: (entries, t) =>
          [...new Set(entries.map((e) => Number(e.level)))]
            .sort((a, b) => a - b)
            .map((l) => ({ value: String(l), label: spellLevel(l, t) })),
        matches: (e, v) => String(e.level) === v,
      },
      facetFilter("school", "school", (t) => t("compendium.filters.school")),
      facetFilter("class", "classes", (t) => t("compendium.filters.class")),
    ],
    compare: (a, b) => Number(a.level) - Number(b.level) || byName(a, b),
  },
  {
    kind: "magic-items",
    group: "magic",
    icon: <Gem />,
    subtitle: (e, t) => join(e.category, e.rarity, e.attunement ? t("compendium.magicItems.attunement") : ""),
    filters: [
      facetFilter("category", "category", (t) => t("compendium.filters.category")),
      facetFilter("rarity", "rarity", (t) => t("compendium.filters.rarity")),
    ],
  },
  {
    kind: "equipment",
    group: "equipment",
    icon: <Backpack />,
    subtitle: (e, t) => join(t(`compendium.equipment.categories.${str(e.category)}`, { defaultValue: str(e.category) }), e.subcategory, e.cost),
    filters: [
      {
        param: "category",
        label: (t) => t("compendium.filters.category"),
        options: (entries, t) =>
          distinct(entries, "category").map((o) => ({
            value: o.value,
            label: t(`compendium.equipment.categories.${o.value}`, { defaultValue: o.value }),
          })),
        matches: (e, v) => e.category === v,
      },
    ],
  },
  {
    kind: "weapon-properties",
    group: "equipment",
    icon: <Sword />,
    subtitle: (e, t) => (e.type === "mastery" ? t("compendium.weaponProperties.mastery") : t("compendium.weaponProperties.property")),
    filters: [],
  },
  {
    kind: "monsters",
    group: "creatures",
    icon: <Skull />,
    subtitle: (e, t) => join(e.cr ? t("compendium.monsters.cr", { cr: str(e.cr) }) : "", [list(e.sizes).join(" or "), str(e.type)].filter(Boolean).join(" ")),
    filters: [
      facetFilter("cr", "cr", (t) => t("compendium.filters.cr"), (a, b) => crValue(a) - crValue(b)),
      facetFilter("type", "type", (t) => t("compendium.filters.type")),
      facetFilter("size", "sizes", (t) => t("compendium.filters.size")),
    ],
  },
  {
    kind: "rules",
    group: "rules",
    icon: <BookMarked />,
    subtitle: (e) => list(e.tags).join(", "),
    filters: [facetFilter("tag", "tags", (t) => t("compendium.filters.tag"))],
  },
  {
    kind: "references",
    group: "rules",
    icon: <BookOpenText />,
    subtitle: (e) => str(e.chapter),
    filters: [facetFilter("chapter", "chapter", (t) => t("compendium.filters.chapter"))],
  },
  { kind: "tables", group: "rules", icon: <Table />, subtitle: () => "", filters: [] },
  { kind: "traps", group: "rules", icon: <Bomb />, subtitle: (e) => str(e.severity), filters: [] },
];

export const CATEGORY_GROUPS: CategoryGroup[] = ["options", "magic", "equipment", "creatures", "rules"];

export function categoryOf(kind: string): Category | undefined {
  return CATEGORIES.find((c) => c.kind === kind);
}

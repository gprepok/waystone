import type { Dnd5eClass, Dnd5eFeat, Dnd5eItem, Dnd5eMagicItem, Dnd5eSpecies, SkillId } from "@waystone/schema";
import { type Ability, SKILLS, magicItemEffect, slugOf } from "./constants";

/**
 * What a character builder needs to ask for, by rules: point buy, the Standard Array, the choices
 * a species or a level 1 class offers, and parsing starting equipment into pack items.
 */

export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;

/** Point Buy: scores 8–15, 27 points. */
export const POINT_BUY_BUDGET = 27;
export const POINT_BUY_COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };

export function pointBuySpent(scores: Record<Ability, number>): number | null {
  let total = 0;
  for (const score of Object.values(scores)) {
    const cost = POINT_BUY_COST[score];
    if (cost === undefined) return null; // out of the 8–15 range
    total += cost;
  }
  return total;
}

export interface NamedChoice {
  /** Stored under `choices[id]`. */
  id: string;
  /** The trait or feature that asks for it. */
  feature: string;
  options: string[];
}

export interface SpeciesChoices {
  /** Skill choices from traits: Human Skillful (any), Elf Keen Senses (one of three). */
  skills?: { feature: string; count: number; options: SkillId[] };
  /** Human Versatile: an Origin feat. */
  originFeat?: { feature: string };
  /** Lineages and ancestries. */
  choices: NamedChoice[];
}

const SPECIES: Record<string, Omit<SpeciesChoices, "choices"> & { choices?: NamedChoice[] }> = {
  dragonborn: {
    choices: [{ id: "draconic-ancestry", feature: "Draconic Ancestry", options: ["Black", "Blue", "Brass", "Bronze", "Copper", "Gold", "Green", "Red", "Silver", "White"] }],
  },
  elf: {
    skills: { feature: "Keen Senses", count: 1, options: ["insight", "perception", "survival"] },
    choices: [{ id: "elven-lineage", feature: "Elven Lineage", options: ["Drow", "High Elf", "Wood Elf"] }],
  },
  gnome: { choices: [{ id: "gnomish-lineage", feature: "Gnomish Lineage", options: ["Forest Gnome", "Rock Gnome"] }] },
  goliath: {
    choices: [{ id: "giant-ancestry", feature: "Giant Ancestry", options: ["Cloud's Jaunt", "Fire's Burn", "Frost's Chill", "Hill's Tumble", "Stone's Endurance", "Storm's Thunder"] }],
  },
  human: {
    skills: { feature: "Skillful", count: 1, options: SKILLS.map((s) => s.id) },
    originFeat: { feature: "Versatile" },
  },
  tiefling: { choices: [{ id: "fiendish-legacy", feature: "Fiendish Legacy", options: ["Abyssal", "Chthonic", "Infernal"] }] },
};

/** The SRD's own species, by full key, so a homebrew species of the same name isn't mistaken for one. */
const srdSpecies = (key: string) => (key.startsWith("srd-5.2:species:") ? SPECIES[slugOf(key)] : undefined);

/** What taking a feat asks for: skill proficiencies to choose (Skilled, or a homebrew feat's `rules`). */
export function featChoices(feat: Dnd5eFeat): { skills?: { count: number; options: SkillId[] } } {
  if (feat.rules?.skills) return { skills: feat.rules.skills };
  // Skilled: three skills or tools; the builder offers skills.
  if (feat.key === "srd-5.2:feat:skilled") return { skills: { count: 3, options: SKILLS.map((s) => s.id) } };
  return {};
}

export function speciesChoices(species: Dnd5eSpecies): SpeciesChoices {
  // A homebrew species says what it offers in its `rules`.
  const known = species.rules ?? srdSpecies(species.key) ?? {};
  return {
    ...(known.skills ? { skills: known.skills } : {}),
    ...(known.originFeat ? { originFeat: known.originFeat } : {}),
    choices: known.choices ?? [],
  };
}

export interface ClassLevelOneChoices {
  skills: { count: number; options: SkillId[] };
  /** Kinds of weapons whose mastery the character can use. */
  weaponMasteries?: number;
  /** Fighter: a Fighting Style feat. */
  fightingStyle?: boolean;
  /** Rogue: skills (among the character's proficiencies) that get Expertise. */
  expertise?: number;
  choices: NamedChoice[];
}

const hasLevelOne = (cls: Dnd5eClass, name: string) => cls.features.some((f) => f.level === 1 && f.name === name);

function tableValue(cls: Dnd5eClass, column: string, level: number): number | undefined {
  const i = cls.featuresTable.columns.findIndex((c) => c.name === column);
  const row = cls.featuresTable.rows.find((r) => Number(r[0]) === level);
  const n = i >= 0 ? Number.parseInt(row?.[i] ?? "", 10) : Number.NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** The choices a class asks for at level 1 (PLANNING.md §7: the builder's class step). */
export function classLevelOneChoices(cls: Dnd5eClass): ClassLevelOneChoices {
  const skillOptions = (cls.coreTraits.skillProficiencies.options ?? [])
    .map((name) => SKILLS.find((s) => s.name.toLowerCase() === name.toLowerCase())?.id)
    .filter((s): s is SkillId => Boolean(s));
  const choices: NamedChoice[] = [];
  if (hasLevelOne(cls, "Divine Order")) choices.push({ id: "divine-order", feature: "Divine Order", options: ["Protector", "Thaumaturge"] });
  if (hasLevelOne(cls, "Primal Order")) choices.push({ id: "primal-order", feature: "Primal Order", options: ["Magician", "Warden"] });
  if (hasLevelOne(cls, "Eldritch Invocations")) {
    const list = cls.optionLists?.find((l) => l.name.startsWith("Eldritch Invocation"));
    const options = (list?.options ?? []).filter((o) => !/Level \d+\+/.test(o.prerequisite ?? "")).map((o) => o.name);
    choices.push({ id: "eldritch-invocation", feature: "Eldritch Invocations", options });
  }
  return {
    skills: { count: cls.coreTraits.skillProficiencies.choose ?? 0, options: skillOptions },
    ...(hasLevelOne(cls, "Weapon Mastery") ? { weaponMasteries: tableValue(cls, "Weapon Mastery", 1) ?? 2 } : {}),
    ...(hasLevelOne(cls, "Fighting Style") ? { fightingStyle: true } : {}),
    ...(hasLevelOne(cls, "Expertise") ? { expertise: 2 } : {}),
    choices,
  };
}

/** One line of a starting equipment option, matched to a pack item where possible. */
export interface StartingItem {
  item?: string;
  name: string;
  quantity: number;
}

const normaliseName = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * "2 Daggers, Arcane Focus (Quarterstaff), Robe, Spellbook, and 5 GP" -> pack items and named
 * leftovers (coins, "Book (prayers)"...). Plurals and "(…)" notes are tried both ways.
 */
/** Runs of spaces (and line breaks) as one space. */
const oneSpaced = (text: string) => text.replace(/\s+/g, " ").trim();

/** "Arcane Focus (Quarterstaff)" as its name and its note in brackets, or null without one. */
function bracketed(text: string): { name: string; note: string } | null {
  if (!text.endsWith(")")) return null;
  const open = text.indexOf("(");
  if (open < 0 || open === text.length - 2) return null;
  return { name: text.slice(0, open).trim(), note: text.slice(open + 1, -1) };
}

export function parseStartingEquipment(text: string, items: Iterable<Dnd5eItem>): StartingItem[] {
  const byName = new Map<string, Dnd5eItem>();
  for (const item of items) byName.set(normaliseName(item.name), item);
  const find = (name: string) => {
    const n = normaliseName(name);
    return byName.get(n) ?? byName.get(n.replace(/s$/, "")) ?? byName.get(n.replace(/es$/, ""));
  };
  // Spaces collapsed first, so the patterns below never weigh one run of spaces against another
  // (which a long one, in a homebrew entry, could make very slow).
  return oneSpaced(text)
    .split(/, (?:and )?|,| and /)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = /^(\d+) (.*)$/.exec(part);
      const quantity = m ? Number(m[1]) : 1;
      const name = (m?.[2] ?? part).trim();
      // "Arcane Focus (Quarterstaff)" is the Quarterstaff; "Book (prayers)" is a Book.
      const inner = bracketed(name);
      const item = (inner ? (find(inner.note) ?? find(inner.name)) : undefined) ?? find(name);
      return item ? { item: item.key, name, quantity } : { name, quantity };
    });
}

/**
 * Which items a magic weapon or armor of a chosen kind can be, from its subtype: "Any Simple or
 * Martial", "Any Melee Weapon", "Longbow or Shortbow", "Any Medium or Heavy, Except Hide Armor"...
 * Empty for magic items that aren't built on another item.
 */
export function baseItemOptions(magic: Dnd5eMagicItem, items: Iterable<Dnd5eItem>): Dnd5eItem[] {
  const subtype = (magic.subtype ?? "").trim();
  if (!subtype || (magic.category !== "Weapon" && magic.category !== "Armor")) return [];
  const all = [...items];
  // A list of names: "Battleaxe, Greataxe, or Halberd".
  const names = oneSpaced(subtype).split(/, (?:or )?|,| or /).map((n) => n.trim().toLowerCase());
  const named = all.filter((i) => names.includes(i.name.toLowerCase()));
  if (named.length && named.length === names.length) return named;

  const at = subtype.toLowerCase().indexOf("except ");
  const except = at >= 0 ? subtype.slice(at + "except ".length).trim().toLowerCase() || undefined : undefined;
  const has = (word: string) => new RegExp(`\\b${word}\\b`, "i").test(subtype);
  return all.filter((i) => {
    if (except && i.name.toLowerCase() === except) return false;
    if (magic.category === "Weapon") {
      if (has("Ammunition")) return i.category === "ammunition";
      const w = i.weapon;
      if (!w) return false;
      if (has("Melee") && w.type !== "Melee") return false;
      if (has("Ranged") && w.type !== "Ranged") return false;
      if (has("Simple") && !has("Martial") && w.category !== "Simple") return false;
      if (has("Martial") && !has("Simple") && w.category !== "Martial") return false;
      return true;
    }
    const a = i.armor;
    if (!a) return false;
    if (has("Shield")) return a.category === "Shield";
    return a.category !== "Shield" && ["Light", "Medium", "Heavy"].some((c) => has(c) && a.category === c);
  });
}

/** The versions of a magic item to choose from: "+1/+2/+3", or a Belt of Giant Strength's giants. */
export function magicVariants(magic: Dnd5eMagicItem): string[] {
  const fromRarities = magic.rarities.flatMap((r) => (r.variant ? [r.variant] : []));
  if (fromRarities.length) return fromRarities;
  const byVariant = magicItemEffect(magic).setScoreByVariant;
  return byVariant ? Object.keys(byVariant[1]) : [];
}

import type { Dnd5eClass, Dnd5eFeat, Dnd5eMagicItem, SkillId } from "@waystone/schema";

/**
 * Rules knowledge the content doesn't spell out as data: which ability each skill uses, which
 * classes cast spells (and how), and the few features and feats that change the sheet's numbers.
 * Everything else (proficiency bonus, spell slots, saving throws, armor...) is read from the pack.
 */

export type Ability = "str" | "dex" | "con" | "int" | "wis" | "cha";

export const ABILITIES: Ability[] = ["str", "dex", "con", "int", "wis", "cha"];

const ABILITY_BY_NAME: Record<string, Ability> = {
  strength: "str",
  dexterity: "dex",
  constitution: "con",
  intelligence: "int",
  wisdom: "wis",
  charisma: "cha",
};

/** "Intelligence" -> "int". */
export function abilityFromName(name: string): Ability | undefined {
  return ABILITY_BY_NAME[name.trim().toLowerCase()];
}

export const SKILLS: { id: SkillId; name: string; ability: Ability }[] = [
  { id: "acrobatics", name: "Acrobatics", ability: "dex" },
  { id: "animal-handling", name: "Animal Handling", ability: "wis" },
  { id: "arcana", name: "Arcana", ability: "int" },
  { id: "athletics", name: "Athletics", ability: "str" },
  { id: "deception", name: "Deception", ability: "cha" },
  { id: "history", name: "History", ability: "int" },
  { id: "insight", name: "Insight", ability: "wis" },
  { id: "intimidation", name: "Intimidation", ability: "cha" },
  { id: "investigation", name: "Investigation", ability: "int" },
  { id: "medicine", name: "Medicine", ability: "wis" },
  { id: "nature", name: "Nature", ability: "int" },
  { id: "perception", name: "Perception", ability: "wis" },
  { id: "performance", name: "Performance", ability: "cha" },
  { id: "persuasion", name: "Persuasion", ability: "cha" },
  { id: "religion", name: "Religion", ability: "int" },
  { id: "sleight-of-hand", name: "Sleight of Hand", ability: "dex" },
  { id: "stealth", name: "Stealth", ability: "dex" },
  { id: "survival", name: "Survival", ability: "wis" },
];

/** "Sleight of Hand" -> "sleight-of-hand". */
export function skillFromName(name: string): SkillId | undefined {
  const id = name.trim().toLowerCase().replace(/\s+/g, "-");
  return SKILLS.find((s) => s.id === id)?.id;
}

export type CasterProgression = "full" | "half" | "pact";

/** Spellcasting classes, by the last part of their key ("srd-5.2:class:wizard" -> "wizard"). */
export const SPELLCASTING: Record<string, { ability: Ability; progression: CasterProgression }> = {
  bard: { ability: "cha", progression: "full" },
  cleric: { ability: "wis", progression: "full" },
  druid: { ability: "wis", progression: "full" },
  sorcerer: { ability: "cha", progression: "full" },
  wizard: { ability: "int", progression: "full" },
  paladin: { ability: "cha", progression: "half" },
  ranger: { ability: "wis", progression: "half" },
  warlock: { ability: "cha", progression: "pact" },
};

/** Unarmored Defense: 10 + Dex + this ability while wearing no armor. */
export const UNARMORED_DEFENSE: Record<string, { ability: Ability; allowsShield: boolean }> = {
  barbarian: { ability: "con", allowsShield: true },
  monk: { ability: "wis", allowsShield: false },
};

/** Species traits that change numbers, by species slug. */
export const SPECIES_EFFECTS: Record<string, { hitPointsPerLevel?: number }> = {
  dwarf: { hitPointsPerLevel: 1 }, // Dwarven Toughness
};

export interface FeatEffect {
  initiativeAddsProficiency?: boolean;
  armoredAcBonus?: number;
  rangedAttackBonus?: number;
  hitPointsPerLevel?: number;
}

/** Feats that change numbers, by feat slug. Ability increases come from the build itself. */
export const FEAT_EFFECTS: Record<string, FeatEffect> = {
  alert: { initiativeAddsProficiency: true },
  defense: { armoredAcBonus: 1 },
  archery: { rangedAttackBonus: 2 },
};

/**
 * What a magic item does on the sheet: a homebrew item says so in its `rules`; the SRD's own items
 * are in the table above, matched by full key so a homebrew item of the same name isn't taken for one.
 */
export function magicItemEffect(item: Dnd5eMagicItem): MagicItemEffect {
  const r = item.rules;
  if (r) {
    return {
      ...(r.armorClass ? { armorClass: r.armorClass } : {}),
      ...(r.saves ? { saves: r.saves } : {}),
      ...(r.unarmoredArmorClass ? { unarmoredArmorClass: r.unarmoredArmorClass } : {}),
      ...(r.setScore ? { setScore: [r.setScore.ability, r.setScore.score] as [Ability, number] } : {}),
      ...(r.spellAttack ? { spellAttack: r.spellAttack } : {}),
    };
  }
  return item.key.startsWith("srd-5.2:magic-item:") ? (MAGIC_ITEM_EFFECTS[slugOf(item.key)] ?? {}) : {};
}

/** What a feat changes on the sheet: a homebrew feat's `rules`, or the SRD table above (by full key). */
export function featEffect(feat: Dnd5eFeat): FeatEffect {
  if (feat.rules) {
    const { skills: _choices, ...effect } = feat.rules;
    return effect;
  }
  return feat.key.startsWith("srd-5.2:feat:") ? (FEAT_EFFECTS[slugOf(feat.key)] ?? {}) : {};
}

/**
 * A class's spellcasting, Unarmored Defense and spellbook: a homebrew class gives them in its
 * `rules`; the SRD's classes are in the tables above, matched by full key.
 */
export function classRules(cls: Dnd5eClass): {
  spellcasting?: { ability: Ability; progression: CasterProgression };
  unarmoredDefense?: { ability: Ability; allowsShield: boolean };
  spellbook: boolean;
} {
  if (cls.rules) {
    return {
      ...(cls.rules.spellcasting ? { spellcasting: cls.rules.spellcasting } : {}),
      ...(cls.rules.unarmoredDefense ? { unarmoredDefense: cls.rules.unarmoredDefense } : {}),
      spellbook: cls.rules.spellbook ?? false,
    };
  }
  if (!cls.key.startsWith("srd-5.2:class:")) return { spellbook: false };
  const slug = slugOf(cls.key);
  return {
    ...(SPELLCASTING[slug] ? { spellcasting: SPELLCASTING[slug] } : {}),
    ...(UNARMORED_DEFENSE[slug] ? { unarmoredDefense: UNARMORED_DEFENSE[slug] } : {}),
    spellbook: SPELLBOOK_CLASSES.has(slug),
  };
}

/** "srd-5.2:class:wizard" -> "wizard". */
export function slugOf(key: string): string {
  return key.slice(key.lastIndexOf(":") + 1);
}

/** Divine and Primal Orders that add Wisdom (minimum +1) to two Intelligence skills. */
export const ORDER_SKILL_BONUS: Record<string, SkillId[]> = {
  Thaumaturge: ["arcana", "religion"],
  Magician: ["arcana", "nature"],
};

/** Orders that grant one extra cantrip of the class's list. */
export const EXTRA_CANTRIP_ORDERS = new Set(["Thaumaturge", "Magician"]);

/** Magic items whose effect is a number, by slug. Weapons, armor and wands read "+N" from the item. */
export interface MagicItemEffect {
  armorClass?: number;
  saves?: number;
  unarmoredArmorClass?: number;
  setScore?: [Ability, number];
  setScoreByVariant?: [Ability, Record<string, number>];
  spellAttackFromVariant?: boolean;
  spellAttack?: number;
}

export const MAGIC_ITEM_EFFECTS: Record<string, MagicItemEffect> = {
  "ring-of-protection": { armorClass: 1, saves: 1 },
  "cloak-of-protection": { armorClass: 1, saves: 1 },
  "bracers-of-defense": { unarmoredArmorClass: 2 },
  "amulet-of-health": { setScore: ["con", 19] },
  "gauntlets-of-ogre-power": { setScore: ["str", 19] },
  "headband-of-intellect": { setScore: ["int", 19] },
  "belt-of-giant-strength": { setScoreByVariant: ["str", { hill: 21, "frost or stone": 23, fire: 25, cloud: 27, storm: 29 }] },
  "wand-of-the-war-mage-1-2-or-3": { spellAttackFromVariant: true },
};

/** At most this many magic items can be attuned at once. */
export const ATTUNEMENT_LIMIT = 3;

/** Conditions that make Speed 0 (2024 rules glossary). */
export const SPEED_ZERO_CONDITIONS = new Set(["Grappled", "Paralyzed", "Petrified", "Restrained", "Unconscious"]);

/** Carrying capacity multiplier on Strength × 15 lb, by size. */
export const CARRY_MULTIPLIER: Record<string, number> = { Tiny: 0.5, Small: 1, Medium: 1, Large: 2, Huge: 4, Gargantuan: 8 };

/** Coins weigh 1 lb per 50; named inventory entries with these names count as coins. */
export const COIN_NAMES = new Set(["CP", "SP", "EP", "GP", "PP"]);

/** Classes that keep a spellbook and prepare from it (6 level 1 spells, +2 per class level). */
export const SPELLBOOK_CLASSES = new Set(["wizard"]);

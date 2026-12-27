import type { SkillId } from "@waystone/schema";
import type { Ability } from "./constants";

/**
 * Where part of a number comes from, so the sheet can explain itself ("+3 Dex, +2 proficiency").
 * No text: the UI turns these into translated labels and content names.
 */
export type Source =
  | { type: "base" }
  | { type: "ability"; ability: Ability }
  | { type: "proficiency"; multiplier?: number }
  | { type: "class"; key: string }
  | { type: "species"; key: string }
  | { type: "background"; key: string }
  | { type: "feat"; key: string }
  | { type: "item"; key: string }
  | { type: "feature"; key: string; name: string }
  | { type: "minimum" }
  | { type: "condition"; name: string };

export interface Part {
  source: Source;
  amount: number;
}

/** A calculated number and its parts (`total` is their sum). */
export interface Value {
  total: number;
  parts: Part[];
}

/** Something in the build that breaks the rules or refers to missing content. */
export interface Issue {
  code:
    | "unknown-content"
    | "level-out-of-range"
    | "background-increases"
    | "class-skill-count"
    | "class-skill-not-offered"
    | "species-size"
    | "untrained-armor"
    | "attunement-limit"
    | "spell-not-on-list"
    | "spell-level-too-high"
    | "spell-class-cannot-cast"
    | "too-many-cantrips"
    | "too-many-prepared"
    | "feat-spell-count"
    | "duplicate-proficiency";
  /** Where in the build, as a JSON Pointer, e.g. "/classes/0/skills". */
  path: string;
  params?: Record<string, string | number>;
}

export type ProficiencyLevel = "none" | "proficient" | "expertise";

export interface AbilityLine {
  score: Value;
  modifier: number;
  save: Value;
  saveProficient: boolean;
}

export interface SkillLine {
  ability: Ability;
  proficiency: ProficiencyLevel;
  bonus: Value;
}

export interface Attack {
  name: string;
  /** The weapon's item key; absent for an Unarmed Strike. */
  item?: string;
  kind: "melee" | "ranged";
  ability: Ability;
  proficient: boolean;
  toHit: Value;
  /** e.g. "1d8 + 3 Slashing" */
  damage: string;
  /** e.g. "1d10 + 3 Slashing" when wielded with two hands (Versatile). */
  versatileDamage?: string;
  properties: string[];
  /** The weapon's mastery property, when the character can use it. */
  mastery?: string;
}

export interface Spellcasting {
  class: string;
  ability: Ability;
  saveDc: Value;
  attack: Value;
  cantrips?: number;
  preparedSpells?: number;
  /** Wizard: spells the spellbook holds at least (6 at level 1, +2 per Wizard level). */
  spellbook?: number;
}

/** A number from the class table that the sheet tracks or shows, e.g. Rages "3", Sneak Attack "2d6". */
export interface ClassResource {
  class: string;
  /** The column's name, e.g. "Rage Damage". */
  name: string;
  /** As printed for the character's level, e.g. "+2", "1d6", "+10 ft.". */
  value: string;
}

export interface Feature {
  source: Source;
  name: string;
  level?: number;
  description: string;
}

export interface CharacterSheet {
  level: number;
  proficiencyBonus: number;
  abilities: Record<Ability, AbilityLine>;
  skills: Record<SkillId, SkillLine>;
  passivePerception: Value;
  initiative: Value;
  armorClass: Value;
  speed: Value;
  size?: string;
  hitPoints: Value;
  hitDice: { die: number; count: number }[];
  attacks: Attack[];
  spellcasting: Spellcasting[];
  /** Spell slots per spell level (index 0 = level 1). */
  spellSlots: number[];
  pactMagic?: { slots: number; slotLevel: number };
  proficiencies: {
    armor: string[];
    weapons: string[];
    tools: string[];
    languages: string[];
  };
  /** Class resources from the class tables, per class. */
  resources: ClassResource[];
  /** Magic items attuned, of the limit (3). */
  attunement: { count: number; limit: number };
  /** Weight carried and carrying capacity, in pounds (coins: 50 to the pound). */
  carrying: { weight: number; capacity: number };
  /** Exhaustion level from the play state (0–6). */
  exhaustion: number;
  features: Feature[];
  issues: Issue[];
}

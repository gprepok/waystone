/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;
export type Ability =
  "Strength" | "Dexterity" | "Constitution" | "Intelligence" | "Wisdom" | "Charisma";
export type AbilityId = "str" | "dex" | "con" | "int" | "wis" | "cha";
/**
 * Who can see this: only the DM, or also players (included in the published player view).
 */
export type Visibility = "dm" | "players";
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;

/**
 * A D&D 5e class (2024 rules). Text fields hold the printed wording (Markdown); structured fields beside them are derived for the character builder.
 */
export interface Dnd5EClass {
  kind: "dnd5e.class";
  schemaVersion: 1;
  key: string;
  name: Name;
  description?: string;
  coreTraits: ClassCoreTraits;
  asLevel1Character?: string;
  asMulticlassCharacter?: string;
  featuresTable: ClassFeaturesTable;
  featuresIntro?: string;
  rules?: ClassRules;
  features: ClassFeature[];
  /**
   * Keys of the subclasses defined for this class in the same pack.
   */
  subclasses: string[];
  /**
   * Option lists used by features, e.g. Metamagic Options, Eldritch Invocation Options.
   */
  optionLists?: ClassOptionList[];
  source: ContentSource;
  /**
   * Homebrew only: whether the published player view includes it (DM-only by default).
   */
  visibility?: Visibility;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  ext?: Extensions;
}
export interface ClassCoreTraits {
  primaryAbility: {
    text: string;
    abilities: Ability[];
  };
  hitPointDie: {
    text: string;
    die: 6 | 8 | 10 | 12;
  };
  savingThrows: {
    text: string;
    /**
     * @minItems 2
     * @maxItems 2
     */
    abilities: [Ability, Ability];
  };
  skillProficiencies: {
    text: string;
    choose: number;
    options: string[];
  };
  weaponProficiencies: PrintedText;
  toolProficiencies?: PrintedText;
  armorTraining: PrintedText;
  startingEquipment: EquipmentChoice;
}
export interface PrintedText {
  text: string;
}
export interface EquipmentChoice {
  text: string;
  options?: {
    id: string;
    items: string;
  }[];
}
/**
 * The class's level table as printed (one row per level, cells as text).
 */
export interface ClassFeaturesTable {
  columns: {
    name: string;
    /**
     * Spanning header, e.g. 'Spell Slots per Spell Level'.
     */
    group?: string;
  }[];
  /**
   * @minItems 20
   * @maxItems 20
   */
  rows: [
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[],
    string[]
  ];
}
/**
 * Rules knowledge a homebrew class gives as data. The SRD's classes are described by the engine itself; everything else (slots, cantrips, prepared spells, resources) comes from the level table.
 */
export interface ClassRules {
  /**
   * The class casts spells from its Spellcasting (or Pact Magic) feature on: its ability, and how its levels count for multiclass spell slots.
   */
  spellcasting?: {
    ability: AbilityId;
    progression: "full" | "half" | "pact";
  };
  /**
   * Without armor, AC is 10 + Dexterity + this ability (Barbarian: Constitution, Shield allowed; Monk: Wisdom, no Shield).
   */
  unarmoredDefense?: {
    ability: AbilityId;
    allowsShield: boolean;
  };
  /**
   * Prepares spells from a spellbook (6 spells, +2 per level), like the Wizard.
   */
  spellbook?: boolean;
}
export interface ClassFeature {
  level: number;
  name: string;
  /**
   * Markdown.
   */
  description: string;
  page?: number;
}
export interface ClassOptionList {
  name: string;
  description: string;
  options: ClassOption[];
}
export interface ClassOption {
  name: string;
  description: string;
  prerequisite?: string;
  cost?: string;
  note?: string;
  /**
   * The 'Repeatable.' text, if the option can be taken more than once.
   */
  repeatable?: string;
  page?: number;
}
export interface ContentSource {
  pack: string;
  /**
   * Page in the source document.
   */
  page?: number;
}
/**
 * Free-form data for plug-ins and future features, keyed by namespace. Preserved as-is.
 */
export interface Extensions {
  [k: string]: unknown | undefined;
}

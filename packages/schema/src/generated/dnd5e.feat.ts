/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;
export type SkillId =
  | "acrobatics"
  | "animal-handling"
  | "arcana"
  | "athletics"
  | "deception"
  | "history"
  | "insight"
  | "intimidation"
  | "investigation"
  | "medicine"
  | "nature"
  | "perception"
  | "performance"
  | "persuasion"
  | "religion"
  | "sleight-of-hand"
  | "stealth"
  | "survival";
/**
 * Who can see this: only the DM, or also players (included in the published player view).
 */
export type Visibility = "dm" | "players";
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;

/**
 * A D&D 5e feat (2024 rules).
 */
export interface Dnd5EFeat {
  kind: "dnd5e.feat";
  schemaVersion: 1;
  key: string;
  name: Name;
  category: "Origin" | "General" | "Fighting Style" | "Epic Boon";
  /**
   * As printed, e.g. 'Level 4+, Strength or Dexterity 13+'.
   */
  prerequisite?: string;
  /**
   * Markdown.
   */
  description?: string;
  rules?: FeatRules;
  repeatable: boolean;
  repeatableText?: string;
  source: ContentSource;
  /**
   * Homebrew only: whether the published player view includes it (DM-only by default).
   */
  visibility?: Visibility;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  ext?: Extensions;
}
/**
 * What a homebrew feat changes in the builder and on the sheet. The SRD's feats are described by the engine itself; other benefits stay as text.
 */
export interface FeatRules {
  /**
   * Skill proficiencies the player chooses (Skilled: three of any).
   */
  skills?: {
    count: number;
    /**
     * @minItems 1
     */
    options: [SkillId, ...SkillId[]];
  };
  /**
   * Add the Proficiency Bonus to Initiative (Alert).
   */
  initiativeAddsProficiency?: boolean;
  /**
   * Extra Hit Points for every character level.
   */
  hitPointsPerLevel?: number;
  /**
   * Bonus to Armor Class while wearing armor (Defense: 1).
   */
  armoredAcBonus?: number;
  /**
   * Bonus to attack rolls with Ranged weapons (Archery: 2).
   */
  rangedAttackBonus?: number;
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

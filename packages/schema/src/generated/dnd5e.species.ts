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
 * A D&D 5e species (2024 rules).
 */
export interface Dnd5ESpecies {
  kind: "dnd5e.species";
  schemaVersion: 1;
  key: string;
  name: Name;
  creatureType: string;
  size: {
    text: string;
    /**
     * Sizes the player can choose from.
     *
     * @minItems 1
     */
    options: ["Tiny" | "Small" | "Medium" | "Large", ...("Tiny" | "Small" | "Medium" | "Large")[]];
  };
  speed: {
    text: string;
    feet?: number;
  };
  description?: string;
  /**
   * @minItems 0
   */
  traits?: SpeciesTrait[];
  rules?: SpeciesRules;
  source: ContentSource;
  /**
   * Homebrew only: whether the published player view includes it (DM-only by default).
   */
  visibility?: Visibility;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  ext?: Extensions;
}
export interface SpeciesTrait {
  name: string;
  /**
   * Markdown, including any tables.
   */
  description: string;
}
/**
 * What a homebrew species changes in the rules engine. The SRD's species are described by the engine itself; text-only traits need nothing here.
 */
export interface SpeciesRules {
  /**
   * Skill proficiencies the player chooses (Human Skillful: one of any; Elf Keen Senses: one of three).
   */
  skills?: {
    /**
     * The trait that grants them.
     */
    feature: string;
    count: number;
    /**
     * @minItems 1
     */
    options: [SkillId, ...SkillId[]];
  };
  /**
   * The species grants an Origin feat of the player's choice (Human Versatile).
   */
  originFeat?: {
    feature: string;
  };
  /**
   * Named choices such as a lineage or an ancestry, stored in the build under the choice's id.
   */
  choices?: {
    id: string;
    feature: string;
    /**
     * @minItems 1
     */
    options: [string, ...string[]];
  }[];
  /**
   * Extra Hit Points for every character level (Dwarven Toughness: 1).
   */
  hitPointsPerLevel?: number;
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

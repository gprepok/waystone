/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;
export type Ability =
  "Strength" | "Dexterity" | "Constitution" | "Intelligence" | "Wisdom" | "Charisma";
/**
 * Who can see this: only the DM, or also players (included in the published player view).
 */
export type Visibility = "dm" | "players";
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;

/**
 * A D&D 5e background (2024 rules): ability scores, an Origin feat, skills, a tool and equipment.
 */
export interface Dnd5EBackground {
  kind: "dnd5e.background";
  schemaVersion: 1;
  key: string;
  name: Name;
  /**
   * The three abilities the background's increases (+2/+1 or +1/+1/+1) apply to.
   *
   * @minItems 3
   * @maxItems 3
   */
  abilityScores: [Ability, Ability, Ability];
  feat: {
    text: string;
    name: string;
    /**
     * e.g. 'Cleric' for Magic Initiate (Cleric).
     */
    option?: string;
    /**
     * Key of the feat in the same pack.
     */
    key?: string;
  };
  /**
   * @minItems 2
   * @maxItems 2
   */
  skills: [string, string];
  tool?: string;
  equipment: EquipmentChoice;
  description?: string;
  source: ContentSource;
  /**
   * Homebrew only: whether the published player view includes it (DM-only by default).
   */
  visibility?: Visibility;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  ext?: Extensions;
}
export interface EquipmentChoice {
  text: string;
  options?: {
    id: string;
    items: string;
  }[];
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

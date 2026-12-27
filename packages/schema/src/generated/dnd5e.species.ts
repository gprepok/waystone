/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;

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
   * @minItems 1
   */
  traits: [SpeciesTrait, ...SpeciesTrait[]];
  source: ContentSource;
  ext?: Extensions;
}
export interface SpeciesTrait {
  name: string;
  /**
   * Markdown, including any tables.
   */
  description: string;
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

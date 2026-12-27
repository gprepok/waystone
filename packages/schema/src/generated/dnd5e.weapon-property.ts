/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;

/**
 * Definition of a weapon property (Finesse, Thrown…) or mastery property (Cleave, Vex…).
 */
export interface Dnd5EWeaponProperty {
  kind: "dnd5e.weapon-property";
  schemaVersion: 1;
  key: string;
  name: Name;
  type: "property" | "mastery";
  description: string;
  source: ContentSource;
  ext?: Extensions;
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

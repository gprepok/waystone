/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;

/**
 * A reference table for DM tools (e.g. XP Budget per Character), cells as printed.
 */
export interface Dnd5ETable {
  kind: "dnd5e.table";
  schemaVersion: 1;
  key: string;
  name: Name;
  columns: {
    name: string;
    group?: string;
  }[];
  rows: string[][];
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

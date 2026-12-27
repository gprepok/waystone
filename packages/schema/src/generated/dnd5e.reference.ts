/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;

/**
 * A section of rules or guidance text (Markdown, sub-headings as ##/###).
 */
export interface Dnd5EReference {
  kind: "dnd5e.reference";
  schemaVersion: 1;
  key: string;
  name: Name;
  chapter: string;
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

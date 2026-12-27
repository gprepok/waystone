/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;

/**
 * A Rules Glossary entry (2024 rules): a term, action, condition, hazard, area of effect…
 */
export interface Dnd5ERule {
  kind: "dnd5e.rule";
  schemaVersion: 1;
  key: string;
  name: Name;
  /**
   * The glossary's family tags, e.g. 'Action', 'Condition', 'Hazard'.
   *
   * @minItems 1
   */
  tags?: [string, ...string[]];
  /**
   * Markdown.
   */
  description: string;
  /**
   * Terms the entry lists, e.g. the fifteen conditions for 'Condition'.
   */
  lists?: string[];
  /**
   * Referenced glossary entries or document sections, as printed.
   */
  seeAlso?: string[];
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

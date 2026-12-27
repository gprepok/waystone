/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;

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
  description: string;
  repeatable: boolean;
  repeatableText?: string;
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

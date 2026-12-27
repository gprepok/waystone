/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;

/**
 * A D&D 5e subclass. A separate kind, so homebrew subclasses can extend existing classes.
 */
export interface Dnd5ESubclass {
  kind: "dnd5e.subclass";
  schemaVersion: 1;
  key: string;
  name: Name;
  /**
   * Key of the class, e.g. 'srd-5.2:class:barbarian'.
   */
  class: string;
  tagline?: string;
  description?: string;
  features: ClassFeature[];
  source: ContentSource;
  ext?: Extensions;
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

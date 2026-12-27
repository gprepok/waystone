/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;

/**
 * An example trap from the Gameplay Toolbox (2024 rules).
 */
export interface Dnd5ETrap {
  kind: "dnd5e.trap";
  schemaVersion: 1;
  key: string;
  name: Name;
  severityText: string;
  /**
   * @minItems 1
   */
  severities: [
    {
      severity: "Nuisance" | "Deadly";
      levels: {
        min: number;
        max: number;
      };
    },
    ...{
      severity: "Nuisance" | "Deadly";
      levels: {
        min: number;
        max: number;
      };
    }[]
  ];
  trigger: string;
  duration: string;
  description: string;
  detectAndDisarm?: string;
  /**
   * Markdown, with its scaling table.
   */
  atHigherLevels?: string;
  otherParts?: {
    name: string;
    description: string;
  }[];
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

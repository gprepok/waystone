/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

/**
 * 26-character ULID (time-sortable unique id).
 */
export type Ulid = string;
export type Name = string;
/**
 * Markdown text.
 */
export type RichText = string;
/**
 * @maxItems 100
 */
export type Tags = string[];
/**
 * Who can see this: only the DM, or also players (included in the published player view).
 */
export type Visibility = "dm" | "players";
/**
 * Markdown notes that are never published to players, regardless of visibility.
 */
export type DmNotes = string;
/**
 * @maxItems 1000
 */
export type Links = Link[];
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;

/**
 * `worlds/<slug>-<id>/world.json`: a setting that can host several campaigns.
 */
export interface WorldDocument {
  kind: "world";
  schemaVersion: 1;
  id: Ulid;
  name: Name;
  summary?: string;
  description?: RichText;
  tags?: Tags;
  visibility: Visibility;
  dmNotes?: DmNotes;
  links?: Links;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  ext?: Extensions;
}
/**
 * Typed reference to another entity (basis for the relationship map).
 */
export interface Link {
  /**
   * Relationship, e.g. 'ally', 'member-of', 'located-in'.
   */
  type: string;
  target: Ulid;
  note?: string;
  visibility?: Visibility;
}
/**
 * Free-form data for plug-ins and future features, keyed by namespace. Preserved as-is.
 */
export interface Extensions {
  [k: string]: unknown | undefined;
}

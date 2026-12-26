/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

/**
 * 26-character ULID (time-sortable unique id).
 */
export type Ulid = string;
export type Name = string;
/**
 * Markdown notes that are never published to players, regardless of visibility.
 */
export type DmNotes = string;
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;

/**
 * `worlds/<world>/campaigns/<campaign>/players/<id>.json`: a real person playing in the campaign.
 */
export interface PlayerDocument {
  kind: "player";
  schemaVersion: 1;
  id: Ulid;
  name: Name;
  pronouns?: string;
  active: boolean;
  dmNotes?: DmNotes;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  ext?: Extensions;
}
/**
 * Free-form data for plug-ins and future features, keyed by namespace. Preserved as-is.
 */
export interface Extensions {
  [k: string]: unknown | undefined;
}

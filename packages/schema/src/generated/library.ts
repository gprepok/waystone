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
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;

/**
 * `library.json` at the root of a library folder.
 */
export interface LibraryDocument {
  kind: "library";
  schemaVersion: 1;
  app: "waystone";
  id: Ulid;
  name: Name;
  description?: RichText;
  createdAt: Timestamp;
  ext?: Extensions;
}
/**
 * Free-form data for plug-ins and future features, keyed by namespace. Preserved as-is.
 */
export interface Extensions {
  [k: string]: unknown | undefined;
}

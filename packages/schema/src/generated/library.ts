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
  /**
   * Library-wide data format, managed by the app. An app only writes to libraries whose format it supports exactly; newer formats open read-only (PLANNING.md §6.5).
   */
  formatVersion: number;
  formatWrittenBy: FormatWrittenBy;
  playerView?: PlayerView;
  ext?: Extensions;
}
/**
 * Which app version set the current formatVersion, and when (on create or upgrade only).
 */
export interface FormatWrittenBy {
  appVersion: string;
  at: Timestamp;
}
/**
 * Present when this library is a published player view (PLANNING.md §6.4): it opens read-only, and only the DM library it was published from may publish into it again.
 */
export interface PlayerView {
  /**
   * Id of the DM's library.
   */
  sourceId: Ulid;
  publishedAt: Timestamp;
}
/**
 * Free-form data for plug-ins and future features, keyed by namespace. Preserved as-is.
 */
export interface Extensions {
  [k: string]: unknown | undefined;
}

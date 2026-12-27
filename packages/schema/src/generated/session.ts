/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

/**
 * 26-character ULID (time-sortable unique id).
 */
export type Ulid = string;
export type Name = string;
/**
 * Real-world calendar date, e.g. 2026-12-26.
 */
export type CalendarDate = string;
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;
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
 * `worlds/<world>/campaigns/<campaign>/sessions/<id>.json`: one game session of a campaign: when it was played, who came, the recap and the DM's notes (PLANNING.md Phase 3). What happened in play (rolls, level-ups) is read from the campaign's event log between `startedAt` and `endedAt`.
 */
export interface SessionDocument {
  kind: "session";
  schemaVersion: 1;
  id: Ulid;
  campaignId: Ulid;
  /**
   * Its place in the campaign: Session 1, 2, 3…
   */
  number: number;
  /**
   * e.g. 'Session 3' or 'Into the Drowned Vaults'.
   */
  name: Name;
  /**
   * The day it is (or was) played.
   */
  date?: CalendarDate;
  /**
   * When play started (the session log begins here).
   */
  startedAt?: Timestamp;
  /**
   * When play ended.
   */
  endedAt?: Timestamp;
  /**
   * Players (of the campaign) who took part.
   */
  attendance?: Ulid[];
  /**
   * What happened, for the players too (Markdown, with @mentions).
   */
  recap?: RichText;
  tags?: Tags;
  visibility: Visibility;
  /**
   * The DM's preparation and private notes.
   */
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

/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

/**
 * 26-character ULID (time-sortable unique id).
 */
export type Ulid = string;
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;

/**
 * One line of an event log (`<stream>/events/YYYY-MM.jsonl`). Not a document kind.
 */
export interface LoggedEventRecord {
  id: Ulid;
  ts: Timestamp;
  /**
   * Dotted event type, e.g. 'dice.roll', 'combat.defeated', 'character.level-up'.
   */
  type: string;
  schemaVersion: 1;
  data: {
    [k: string]: unknown | undefined;
  };
}

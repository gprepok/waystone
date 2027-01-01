/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

/**
 * 26-character ULID (time-sortable unique id).
 */
export type Ulid = string;
export type Name = string;
/**
 * A group of the same creature: a compendium monster (SRD or homebrew) by key, or one of the world's NPCs.
 */
export type EncounterMonster = (
  | {
      monster: string;
    }
  | {
      npcId: string;
    }
) & {
  /**
   * Short id, unique within the encounter.
   */
  id: string;
  /**
   * Compendium key, e.g. 'srd-5.2:monster:sahuagin'.
   */
  monster?: string;
  npcId?: Ulid;
  count: number;
};
export type QuestReward = ItemReward | CoinReward | XpReward | OtherReward;
/**
 * Who can see this: only the DM, or also players (included in the published player view).
 */
export type Visibility = "dm" | "players";
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;
/**
 * @maxItems 100
 */
export type Tags = string[];
/**
 * Markdown notes that are never published to players, regardless of visibility.
 */
export type DmNotes = string;

/**
 * `worlds/<world>/campaigns/<campaign>/encounters/<id>.json`: a prepared encounter (PLANNING.md Phase 3.7): a fight (which monsters and how many), or one with no fight (a trap, a chest, a bribe) resolved in play; where, and its treasure. Loot found in play is saved as one too. Its difficulty is worked out from the party when it is shown, not stored.
 */
export interface EncounterDocument {
  kind: "encounter";
  schemaVersion: 1;
  id: Ulid;
  campaignId: Ulid;
  name: Name;
  summary?: string;
  /**
   * Where it is meant to happen.
   */
  locationId?: Ulid;
  /**
   * Ready to run, or done (fought, resolved, passed by, or found).
   */
  status: "ready" | "done";
  /**
   * @maxItems 50
   */
  monsters?: EncounterMonster[];
  /**
   * What the party can win, in the same form as a quest's possible rewards.
   *
   * @maxItems 100
   */
  treasure?: QuestReward[];
  /**
   * XP for resolving it: all of it for an encounter with no fight, on top of the creatures' XP for a fight won.
   */
  xp?: number;
  /**
   * Loot found in play, saved as an encounter on the spot (Play's Found loot).
   */
  found?: boolean;
  outcome?: EncounterOutcome;
  tags?: Tags;
  visibility: Visibility;
  /**
   * Tactics, terrain, what happens if they flee.
   */
  dmNotes?: DmNotes;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  ext?: Extensions;
}
export interface ItemReward {
  /**
   * Short id, unique within the quest, so edits made in two places can be merged.
   */
  id: string;
  type: "item";
  /**
   * Compendium key of an item or magic item.
   */
  item: string;
  quantity: number;
  /**
   * A condition or remark, e.g. 'if the captain survives'.
   */
  note?: string;
  visibility: Visibility;
}
export interface CoinReward {
  /**
   * Short id, unique within the quest, so edits made in two places can be merged.
   */
  id: string;
  type: "coins";
  amount: number;
  unit: "cp" | "sp" | "ep" | "gp" | "pp";
  /**
   * A condition or remark, e.g. 'if the captain survives'.
   */
  note?: string;
  visibility: Visibility;
}
export interface XpReward {
  /**
   * Short id, unique within the quest, so edits made in two places can be merged.
   */
  id: string;
  type: "xp";
  amount: number;
  /**
   * A condition or remark, e.g. 'if the captain survives'.
   */
  note?: string;
  visibility: Visibility;
}
export interface OtherReward {
  /**
   * Short id, unique within the quest, so edits made in two places can be merged.
   */
  id: string;
  type: "other";
  /**
   * e.g. 'A favour from the Harbourmaster'.
   */
  text: string;
  /**
   * A condition or remark, e.g. 'if the captain survives'.
   */
  note?: string;
  visibility: Visibility;
}
/**
 * How and when it ended, in play.
 */
export interface EncounterOutcome {
  /**
   * Won (a fight), resolved or passed by (no fight), or found (Found loot).
   */
  result: "won" | "resolved" | "passed" | "found";
  /**
   * The session it ended in.
   */
  sessionId?: Ulid;
  at: Timestamp;
}
/**
 * Free-form data for plug-ins and future features, keyed by namespace. Preserved as-is.
 */
export interface Extensions {
  [k: string]: unknown | undefined;
}

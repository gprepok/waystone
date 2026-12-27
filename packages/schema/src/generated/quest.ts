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
 * Short id, unique within the quest, so edits made in two places can be merged.
 */
export type ItemId = string;
/**
 * Who can see this: only the DM, or also players (included in the published player view).
 */
export type Visibility = "dm" | "players";
export type QuestReward = ItemReward | CoinReward | XpReward | OtherReward;
/**
 * A condition or remark, e.g. 'if the captain survives'.
 */
export type Note = string;
/**
 * @maxItems 100
 */
export type Tags = string[];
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
 * `worlds/<world>/campaigns/<campaign>/quests/<id>.json`: a quest or objective of a campaign, with a checklist of objectives and its possible rewards (PLANNING.md Phase 1b).
 */
export interface QuestDocument {
  kind: "quest";
  schemaVersion: 1;
  id: Ulid;
  campaignId: Ulid;
  name: Name;
  status: "rumoured" | "active" | "completed" | "failed" | "abandoned";
  summary?: string;
  description?: RichText;
  /**
   * The NPC who gives the quest.
   */
  giverId?: Ulid;
  /**
   * World locations the quest takes place in.
   */
  locationIds?: Ulid[];
  /**
   * @maxItems 100
   */
  objectives?: QuestObjective[];
  /**
   * Possible rewards: what the quest may bring (handing them out is not tracked).
   *
   * @maxItems 100
   */
  rewards?: QuestReward[];
  tags?: Tags;
  visibility: Visibility;
  dmNotes?: DmNotes;
  links?: Links;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  ext?: Extensions;
}
export interface QuestObjective {
  id: ItemId;
  text: string;
  done: boolean;
  /**
   * DM-only objectives are secret steps the players don't know about yet.
   */
  visibility: Visibility;
}
export interface ItemReward {
  id: ItemId;
  type: "item";
  /**
   * Compendium key of an item or magic item.
   */
  item: string;
  quantity: number;
  note?: Note;
  visibility: Visibility;
}
export interface CoinReward {
  id: ItemId;
  type: "coins";
  amount: number;
  unit: "cp" | "sp" | "ep" | "gp" | "pp";
  note?: Note;
  visibility: Visibility;
}
export interface XpReward {
  id: ItemId;
  type: "xp";
  amount: number;
  note?: Note;
  visibility: Visibility;
}
export interface OtherReward {
  id: ItemId;
  type: "other";
  /**
   * e.g. 'A favour from the Harbourmaster'.
   */
  text: string;
  note?: Note;
  visibility: Visibility;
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

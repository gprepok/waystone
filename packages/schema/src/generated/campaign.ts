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
 * Real-world calendar date, e.g. 2026-12-26.
 */
export type CalendarDate = string;
export type StashItem = (
  | {
      item: string;
    }
  | {
      name: string;
    }
) & {
  /**
   * Short id, unique within the stash.
   */
  id: string;
  /**
   * Compendium key of an item or magic item.
   */
  item?: string;
  /**
   * For things that aren't in the compendium.
   */
  name?: string;
  quantity: number;
  /**
   * Pounds each, for things that aren't in the compendium.
   */
  weight?: number;
  /**
   * The character carrying it: it counts towards their carrying capacity.
   */
  carriedBy?: Ulid;
  /**
   * Carried by something else (the cart, a mule): it counts against no one.
   */
  carrier?: string;
  /**
   * DM-only: players see its cover name, or nothing.
   */
  visibility?: Visibility;
  /**
   * What players see while it's DM-only, e.g. 'a carved wand'.
   */
  cover?: string;
};
/**
 * Who can see this: only the DM, or also players (included in the published player view).
 */
export type Visibility = "dm" | "players";
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;
/**
 * Markdown notes that are never published to players, regardless of visibility.
 */
export type DmNotes = string;
/**
 * @maxItems 1000
 */
export type Links = Link[];

/**
 * `worlds/<world>/campaigns/<slug>-<id>/campaign.json`: a game run in a world with one ruleset.
 */
export interface CampaignDocument {
  kind: "campaign";
  schemaVersion: 1;
  id: Ulid;
  worldId: Ulid;
  name: Name;
  system: GameSystemRef;
  status: "planning" | "active" | "paused" | "completed";
  summary?: string;
  description?: RichText;
  levelRange?: LevelRange;
  /**
   * Overall tone, e.g. 'grim', 'heroic', 'lighthearted'.
   */
  tone?: string;
  themes?: Tags;
  involves?: CampaignInvolves;
  /**
   * Players (real people) taking part.
   */
  playerIds?: Ulid[];
  startDate?: CalendarDate;
  /**
   * Free-text in-world start date until calendars are supported.
   */
  inWorldDate?: string;
  clock?: CampaignClock;
  stash?: PartyStash;
  /**
   * How characters advance: by milestone (the DM says when; the default) or by experience points awarded in Wrap-up.
   */
  advancement?: "milestone" | "xp";
  /**
   * Where the party is now: the world location Play mode last moved it to.
   */
  partyLocationId?: Ulid;
  /**
   * Secrets and clues the party can find, campaign-wide; each may be tied to a location. DM-only: players learn them through play and recaps.
   *
   * @maxItems 500
   */
  secrets?: CampaignSecret[];
  tags?: Tags;
  visibility: Visibility;
  dmNotes?: DmNotes;
  links?: Links;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  ext?: Extensions;
}
/**
 * Game system module and ruleset this campaign uses.
 */
export interface GameSystemRef {
  /**
   * System module id, e.g. 'dnd5e'.
   */
  id: string;
  /**
   * Ruleset within the system, e.g. '2024' (SRD 5.2) or '2014' (SRD 5.1).
   */
  ruleset: string;
}
/**
 * Expected character levels (the system module defines the valid range).
 */
export interface LevelRange {
  min: number;
  max: number;
}
/**
 * Which of the world's locations, NPCs, factions and lore this campaign involves (ids).
 */
export interface CampaignInvolves {
  locations?: Ulid[];
  npcs?: Ulid[];
  factions?: Ulid[];
  lore?: Ulid[];
}
/**
 * The in-game time: a day number and minutes into it (calendars can name days later), and the weather.
 */
export interface CampaignClock {
  day: number;
  minutes: number;
  weather?: string;
}
/**
 * What the party owns together: coins, and items nobody has taken yet (each perhaps carried by someone), with where it all came from and went.
 */
export interface PartyStash {
  coins?: StashCoins;
  /**
   * @maxItems 1000
   */
  items?: StashItem[];
  /**
   * @maxItems 2000
   */
  history?: StashEntry[];
}
/**
 * Coins by kind.
 */
export interface StashCoins {
  cp?: number;
  sp?: number;
  ep?: number;
  gp?: number;
  pp?: number;
}
export interface StashEntry {
  id: string;
  at: Timestamp;
  /**
   * The session it happened in, if any.
   */
  sessionId?: Ulid;
  /**
   * In (from loot or by hand), given to a character, coins split, spent, sold, put in from a character, or taken out.
   */
  kind: "in" | "given" | "split" | "spent" | "sold" | "from" | "removed";
  /**
   * The items, in words.
   */
  what?: string;
  coins?: StashCoins1;
  /**
   * Who got it, or whom it came from.
   *
   * @maxItems 100
   */
  characters?: Ulid[];
  /**
   * What for, or where from.
   */
  note?: string;
  visibility?: Visibility;
}
/**
 * Coins by kind.
 */
export interface StashCoins1 {
  cp?: number;
  sp?: number;
  ep?: number;
  gp?: number;
  pp?: number;
}
export interface CampaignSecret {
  /**
   * Short id, unique within the campaign.
   */
  id: string;
  text: string;
  /**
   * Where it is found, if anywhere in particular.
   */
  locationId?: Ulid;
  found: boolean;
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

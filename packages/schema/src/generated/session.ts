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
 * Short id, unique within its list.
 */
export type ItemId = string;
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
  /**
   * The planned scenes, in the order the DM expects them (PLANNING.md Phase 3.9): a plan, not a script. DM-only.
   *
   * @maxItems 100
   */
  scenes?: SessionScene[];
  /**
   * Loose threads left at the end of this session, to pick up next time. DM-only.
   *
   * @maxItems 200
   */
  threads?: CheckItem[];
  /**
   * What to have ready before the session starts. DM-only.
   *
   * @maxItems 100
   */
  checklist?: CheckItem[];
  /**
   * Loot handed out in Wrap-up (PLANNING.md Phase 3.10): each reward of an encounter's treasure or a completed quest, once, so nothing is given twice. DM-only.
   *
   * @maxItems 500
   */
  awarded?: SessionAward[];
  xpAwarded?: SessionXpAward;
  fight?: SessionFight;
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
export interface SessionScene {
  id: ItemId;
  title: string;
  /**
   * What is meant to happen.
   */
  summary?: string;
  kinds?: ("social" | "exploration" | "fight" | "puzzle" | "travel" | "rest")[];
  locationId?: Ulid;
  /**
   * @maxItems 50
   */
  npcIds?: Ulid[];
  encounterId?: Ulid;
  /**
   * Traps, terrain, what to read out… (Markdown).
   */
  notes?: string;
  done?: boolean;
}
export interface CheckItem {
  id: ItemId;
  text: string;
  done?: boolean;
}
export interface SessionAward {
  /**
   * The encounter or quest the reward is from.
   */
  source: Ulid;
  /**
   * The reward's id in that encounter's treasure or quest's rewards.
   */
  reward: ItemId;
  /**
   * The characters it went to (several when coins were split).
   */
  to?: Ulid[];
  /**
   * Left behind, or handled outside the app.
   */
  left?: boolean;
  /**
   * Put in the party stash.
   */
  stash?: boolean;
}
/**
 * The session's XP, given out in Wrap-up (in a campaign that advances by XP), once. DM-only.
 */
export interface SessionXpAward {
  at: Timestamp;
  /**
   * XP each character got.
   */
  each: number;
  /**
   * @maxItems 100
   */
  to: Ulid[];
}
/**
 * The fight being run, if any (PLANNING.md Phase 3.8): the turn order and the monsters' state. Characters' Hit Points, conditions, concentration and death saves stay on their sheets. A finished fight is kept in the log, not here.
 */
export interface SessionFight {
  /**
   * The prepared encounter it was started from.
   */
  encounterId?: Ulid;
  name: Name;
  startedAt: Timestamp;
  /**
   * 0 while initiative is being rolled.
   */
  round: number;
  /**
   * The id of the combatant whose turn it is.
   */
  turn?: string;
  /**
   * @maxItems 200
   */
  combatants: Combatant[];
}
/**
 * A character of the campaign, a compendium monster (SRD or homebrew) by key, one of the world's NPCs, or a creature with only a name.
 */
export interface Combatant {
  id: string;
  characterId?: Ulid;
  monster?: string;
  npcId?: Ulid;
  name: Name;
  initiative?: number;
  /**
   * A creature's current HP (a character's are on its sheet).
   */
  hitPoints?: number;
  maxHitPoints?: number;
  tempHitPoints?: number;
  armorClass?: number;
  conditions?: string[];
  concentration?: string;
  /**
   * Out of the fight (dead, fled, surrendered): its turns are skipped.
   */
  defeated?: boolean;
}
/**
 * Free-form data for plug-ins and future features, keyed by namespace. Preserved as-is.
 */
export interface Extensions {
  [k: string]: unknown | undefined;
}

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
export type Text = string;
export type AbilityScore = number;
export type SaveBonus = number;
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
 * `worlds/<world>/entities/npcs/<id>.json`: a non-player character or creature of a world, with an optional light stat block the DM edits freely (copied from a compendium monster or written from scratch).
 */
export interface NpcDocument {
  kind: "npc";
  schemaVersion: 1;
  id: Ulid;
  worldId: Ulid;
  name: Name;
  /**
   * A named person (npc) or a kind of creature (e.g. 'Sahuagin raiders').
   */
  category: "npc" | "creature";
  summary?: string;
  /**
   * A picture of it (a view, a portrait).
   */
  picture?: Picture;
  description?: RichText;
  /**
   * Toward the party, as in the 2024 rules' Influence action.
   */
  attitude?: "friendly" | "indifferent" | "hostile";
  status?: "alive" | "dead" | "missing" | "unknown";
  /**
   * Free-text place, for places not recorded as locations.
   */
  location?: string;
  /**
   * The world location where they are usually found.
   */
  locationId?: Ulid;
  /**
   * Free-text group, for groups not recorded as factions.
   */
  faction?: string;
  /**
   * The world faction they belong to.
   */
  factionId?: Ulid;
  /**
   * The compendium monster the stat block was copied from, e.g. 'srd-5.2:monster:bandit-captain'.
   */
  source?: string;
  stats?: LightStatBlock;
  tags?: Tags;
  visibility: Visibility;
  dmNotes?: DmNotes;
  links?: Links;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  ext?: Extensions;
}
/**
 * A picture stored in the library (PLANNING.md Phase 3b, M1): a PNG, JPEG or WebP file in its world's assets folder, with its size so it can be laid out before it loads.
 */
export interface Picture {
  asset: string;
  width: number;
  height: number;
  /**
   * What it shows, for screen readers.
   */
  alt?: string;
}
/**
 * A stat block as the DM reads it: short texts plus ability scores. Saves default to the ability modifier.
 */
export interface LightStatBlock {
  /**
   * Size, type and alignment, e.g. 'Medium Humanoid, Neutral'.
   */
  creature?: Text;
  armorClass?: Text;
  initiative?: Text;
  hitPoints?: Text;
  speed?: Text;
  abilities: {
    str: AbilityScore;
    dex: AbilityScore;
    con: AbilityScore;
    int: AbilityScore;
    wis: AbilityScore;
    cha: AbilityScore;
  };
  /**
   * Saving throw bonuses that differ from the ability modifier.
   */
  saves?: {
    str?: SaveBonus;
    dex?: SaveBonus;
    con?: SaveBonus;
    int?: SaveBonus;
    wis?: SaveBonus;
    cha?: SaveBonus;
  };
  skills?: Text;
  vulnerabilities?: Text;
  resistances?: Text;
  immunities?: Text;
  gear?: Text;
  senses?: Text;
  languages?: Text;
  challenge?: Text;
  traits?: RichText;
  actions?: RichText;
  bonusActions?: RichText;
  reactions?: RichText;
  legendaryActions?: RichText;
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

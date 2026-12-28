/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

/**
 * 26-character ULID (time-sortable unique id).
 */
export type Ulid = string;
export type Name = string;
/**
 * Short id, unique within its list.
 */
export type ItemId = string;
export type Fraction = number;
/**
 * Who can see this: only the DM, or also players (included in the published player view).
 */
export type Visibility = "dm" | "players";
/**
 * @maxItems 100
 */
export type Tags = string[];
/**
 * Markdown notes that are never published to players, regardless of visibility.
 */
export type DmNotes = string;
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;

/**
 * `worlds/<world>/maps/<id>.json`: a map of one location, or of the whole world when it names none (PLANNING.md Phase 3b). A location can have several maps (floors, later versions); the one with the lowest `order` is shown first. Pins, placement on the parent location's map, scale and drawings come in later steps.
 */
export interface MapDocument {
  kind: "map";
  schemaVersion: 1;
  id: Ulid;
  worldId: Ulid;
  /**
   * The place it shows; none for a map of the whole world.
   */
  locationId?: Ulid;
  /**
   * e.g. 'Ground floor', 'After the fire'.
   */
  name: Name;
  summary?: string;
  /**
   * The map's picture.
   */
  picture?: Picture;
  /**
   * Pins on the map (PLANNING.md Phase 3b, M3). Positions are fractions of the picture (0 to 1 from its left and top), so they stay put if the picture is replaced.
   *
   * @maxItems 500
   */
  pins?: MapPin[];
  /**
   * Names written on the map (PLANNING.md Phase 3b, M3), which grow and shrink with it.
   *
   * @maxItems 500
   */
  labels?: MapLabel[];
  /**
   * Among the place's maps, lowest first: the first is the place's default map.
   */
  order?: number;
  tags?: Tags;
  visibility: Visibility;
  dmNotes?: DmNotes;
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
export interface MapPin {
  id: ItemId;
  x: Fraction;
  y: Fraction;
  /**
   * Shown beside it; the linked thing's name when empty.
   */
  label?: string;
  link?: MapPinLink;
  icon?:
    "pin" | "tower" | "house" | "anchor" | "door" | "camp" | "fight" | "danger" | "skull" | "star";
  color?: "violet" | "gold" | "orange" | "green" | "red" | "blue";
  /**
   * A few words shown when it's opened (Markdown).
   */
  note?: string;
  visibility: Visibility;
}
/**
 * What the pin is: a place, an NPC, an encounter or a quest.
 */
export interface MapPinLink {
  kind: "location" | "npc" | "encounter" | "quest";
  id: Ulid;
}
export interface MapLabel {
  id: ItemId;
  x: Fraction;
  y: Fraction;
  text: string;
  size?: "small" | "medium" | "large";
  visibility: Visibility;
}
/**
 * Free-form data for plug-ins and future features, keyed by namespace. Preserved as-is.
 */
export interface Extensions {
  [k: string]: unknown | undefined;
}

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
 * `worlds/<world>/entities/locations/<id>.json`: a place in a world. Places nest through `parentId` (a tavern in a city in a region).
 */
export interface LocationDocument {
  kind: "location";
  schemaVersion: 1;
  id: Ulid;
  worldId: Ulid;
  name: Name;
  type:
    | "region"
    | "city"
    | "town"
    | "village"
    | "district"
    | "dungeon"
    | "building"
    | "landmark"
    | "other";
  /**
   * The location this one is in. A missing parent (e.g. deleted) puts it at the top level.
   */
  parentId?: Ulid;
  summary?: string;
  /**
   * A picture of it (a view, a portrait).
   */
  picture?: Picture;
  description?: RichText;
  /**
   * Text to read to the players when they arrive (Markdown). DM-only until read: it stays out of the player view.
   */
  readAloud?: RichText;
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

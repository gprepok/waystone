/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

/**
 * 26-character ULID (time-sortable unique id).
 */
export type Ulid = string;
export type Name = string;
export type MapShape = MapStroke | MapArea | MapBuilding | MapStamp;
/**
 * Short id, unique within its list.
 */
export type ItemId = string;
/**
 * x1, y1, x2, y2…: the points, flat.
 *
 * @minItems 2
 * @maxItems 20000
 */
export type Points = [number, number, ...number[]];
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
  drawing?: MapDrawing;
  scale?: MapScale;
  /**
   * Named areas on the map (PLANNING.md Phase 3b, M6): kingdoms, districts, faction territory.
   *
   * @maxItems 200
   */
  areas?: MapRegion[];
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
  placement?: MapPlacement;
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
/**
 * A map drawn in Waystone (PLANNING.md Phase 3b, M5): shapes, not pixels, so it stays editable and sharp at any zoom. Drawn on its own background, or over the map's picture (traced) when it has one. Coordinates are in its own pixels.
 */
export interface MapDrawing {
  width: number;
  height: number;
  /**
   * 'none' over the map's picture.
   */
  background: "parchment" | "grid-paper" | "none";
  grid?: {
    kind: "none" | "squares" | "hexes";
    /**
     * A square's (or hex's) width, in the drawing's pixels.
     */
    size: number;
    /**
     * What a square stands for, e.g. '5 ft'.
     */
    label?: string;
  };
  /**
   * Drawn in order, later ones on top.
   *
   * @maxItems 5000
   */
  shapes: MapShape[];
}
/**
 * A freehand stroke: a terrain brush, or a path (road, river, wall), smoothed through its points.
 */
export interface MapStroke {
  id: ItemId;
  type: "stroke";
  style: "land" | "water" | "forest" | "hills" | "swamp" | "road" | "river" | "wall";
  width: number;
  points: Points;
}
/**
 * A closed area (a district, a kingdom, a field), shaded.
 */
export interface MapArea {
  id: ItemId;
  type: "area";
  points: Points;
}
export interface MapBuilding {
  id: ItemId;
  type: "building";
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface MapStamp {
  id: ItemId;
  type: "stamp";
  stamp:
    | "tree"
    | "tower"
    | "house"
    | "rocks"
    | "ship"
    | "mountain"
    | "waves"
    | "bridge"
    | "cave"
    | "castle"
    | "ruins"
    | "temple"
    | "camp";
  x: number;
  y: number;
  size: number;
}
/**
 * How far the map's width is in the world (PLANNING.md Phase 3b, M6), set by measuring a known distance on it: kept apart from the picture's resolution.
 */
export interface MapScale {
  unit: "ft" | "m" | "mi" | "km";
  /**
   * The map's width, in `unit`.
   */
  width: number;
}
export interface MapRegion {
  id: ItemId;
  name: string;
  link?: MapPinLink;
  /**
   * Its outline: x1, y1, x2, y2… as fractions of the map.
   *
   * @minItems 6
   * @maxItems 4000
   */
  points: [Fraction, Fraction, Fraction, Fraction, Fraction, Fraction, ...Fraction[]];
  color?: "violet" | "gold" | "orange" | "green" | "red" | "blue";
  /**
   * A few words shown when it's opened (Markdown).
   */
  note?: string;
  visibility: Visibility;
}
/**
 * What a pin or an area stands for: a place, an NPC, an encounter, a quest or a faction.
 */
export interface MapPinLink {
  kind: "location" | "npc" | "encounter" | "quest" | "faction";
  id: Ulid;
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
export interface MapLabel {
  id: ItemId;
  x: Fraction;
  y: Fraction;
  text: string;
  size?: "small" | "medium" | "large";
  visibility: Visibility;
}
/**
 * Where this map sits on another map (PLANNING.md Phase 3b, M4): a city's on its region's, a building's on its city's. Zooming into it there fades into this map. In fractions of the other map's picture; its height follows from this map's own shape. A place's other maps (floors, versions) without a placement of their own share the first one's.
 */
export interface MapPlacement {
  /**
   * The map it is placed on.
   */
  mapId: Ulid;
  /**
   * Its centre, from the left.
   */
  x: Fraction;
  /**
   * Its centre, from the top.
   */
  y: Fraction;
  /**
   * How wide it is, as a share of the other map's width.
   */
  width: number;
  /**
   * Degrees, clockwise.
   */
  rotation?: number;
}
/**
 * Free-form data for plug-ins and future features, keyed by namespace. Preserved as-is.
 */
export interface Extensions {
  [k: string]: unknown | undefined;
}

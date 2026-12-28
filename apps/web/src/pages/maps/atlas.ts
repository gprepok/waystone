import type { MapPlacement } from "@waystone/schema";
import { type StoredWorldMap, byOrder, surfaceOf } from "../../data/maps";

/**
 * The atlas's sums (PLANNING.md Phase 3b, M4). A map placed on another (a city's on its region's)
 * is drawn there in a frame; zooming in until the frame fills most of the view fades its own
 * picture in, then its pins, and so on down. A place's maps (floors, versions) share one frame:
 * the placement of the first one placed; which of them shows is the viewer's choice.
 *
 * Positions inside a map are in its picture's pixels; screen positions in the viewer's pixels.
 */

export interface Point {
  x: number;
  y: number;
}

/** The maps of one place placed on a map: one frame, any of them shown in it. */
export interface ChildGroup {
  locationId: string | undefined;
  maps: StoredWorldMap[];
  placement: MapPlacement;
  shown: StoredWorldMap;
}

/** A child map's frame inside its parent, in the parent's picture pixels. */
export interface Frame {
  /** Centre. */
  cx: number;
  cy: number;
  width: number;
  height: number;
  /** Radians, clockwise. */
  rotation: number;
  /** Parent pixels per child pixel. */
  k: number;
}

/** The share of the view a child map must fill to start showing its picture, and to show it fully. */
export const FADE_FROM = 0.3;
export const FADE_TO = 0.55;

export function childGroups(all: StoredWorldMap[], parent: StoredWorldMap, floors: Record<string, string> = {}): ChildGroup[] {
  // Each place's maps; the frame is the first (in order) placed on this map.
  const byPlace = new Map<string, StoredWorldMap[]>();
  for (const m of all) {
    if (m.data.id === parent.data.id || m.data.worldId !== parent.data.worldId) continue;
    const key = m.data.locationId ?? "";
    byPlace.set(key, [...(byPlace.get(key) ?? []), m]);
  }
  const out: ChildGroup[] = [];
  for (const [key, list] of byPlace) {
    const maps = [...list].sort(byOrder);
    const placed = maps.find((m) => m.data.placement?.mapId === parent.data.id && surfaceOf(m.data));
    if (!placed?.data.placement) continue;
    // Maps of the place placed elsewhere (another region's map) don't share this frame.
    const group = maps.filter((m) => surfaceOf(m.data) && (!m.data.placement || m.data.placement.mapId === parent.data.id));
    const shown = group.find((m) => m.data.id === floors[key]) ?? group.find((m) => m.data.placement) ?? placed;
    out.push({ locationId: placed.data.locationId, maps: group, placement: placed.data.placement, shown });
  }
  return out;
}

export function frameOf(placement: MapPlacement, parent: { width: number; height: number }, child: { width: number; height: number }): Frame {
  const width = placement.width * parent.width;
  const k = width / child.width;
  return { cx: placement.x * parent.width, cy: placement.y * parent.height, width, height: child.height * k, rotation: ((placement.rotation ?? 0) * Math.PI) / 180, k };
}

/** A point in the child map (its pixels) where it lies in the parent. */
export function toParent(f: Frame, p: Point, child: { width: number; height: number }): Point {
  const dx = (p.x - child.width / 2) * f.k;
  const dy = (p.y - child.height / 2) * f.k;
  const cos = Math.cos(f.rotation);
  const sin = Math.sin(f.rotation);
  return { x: f.cx + dx * cos - dy * sin, y: f.cy + dx * sin + dy * cos };
}

/** A point in the parent (its pixels) where it lies in the child map. */
export function toChild(f: Frame, p: Point, child: { width: number; height: number }): Point {
  const dx = p.x - f.cx;
  const dy = p.y - f.cy;
  const cos = Math.cos(-f.rotation);
  const sin = Math.sin(-f.rotation);
  return { x: (dx * cos - dy * sin) / f.k + child.width / 2, y: (dx * sin + dy * cos) / f.k + child.height / 2 };
}

/** How far a child map's picture has faded in, by how much of the view's width its frame fills. */
export function fade(frameScreenWidth: number, viewWidth: number): number {
  const share = frameScreenWidth / Math.max(1, viewWidth);
  return Math.max(0, Math.min(1, (share - FADE_FROM) / (FADE_TO - FADE_FROM)));
}

/** One step of the chain from the map on the page down to the one you're looking at. */
export interface Level {
  map: StoredWorldMap;
  group?: ChildGroup;
  /** Screen pixels per this map's picture pixel. */
  scale: number;
  /** This map's picture pixels to the root map's. */
  toRoot: (p: Point) => Point;
}

/**
 * The chain of maps you're looking at: the map on the page, then each placed map whose picture has
 * fully faded in and holds the middle of the view.
 */
export function levelsAt(
  all: StoredWorldMap[],
  root: StoredWorldMap,
  view: { scale: number; x: number; y: number },
  viewport: { width: number; height: number },
  floors: Record<string, string> = {},
): Level[] {
  const chain: Level[] = [{ map: root, scale: view.scale, toRoot: (p) => p }];
  // The middle of the view, in the current map's pixels.
  let centre: Point = { x: (viewport.width / 2 - view.x) / view.scale, y: (viewport.height / 2 - view.y) / view.scale };
  const seen = new Set([root.data.id]);
  for (;;) {
    const here = chain[chain.length - 1]!;
    const picture = surfaceOf(here.map.data);
    if (!picture) break;
    const next = childGroups(all, here.map, floors).find((g) => {
      const child = surfaceOf(g.shown.data)!;
      const f = frameOf(g.placement, picture, child);
      if (fade(f.width * here.scale, viewport.width) < 1) return false;
      const local = toChild(f, centre, child);
      return local.x >= 0 && local.y >= 0 && local.x <= child.width && local.y <= child.height;
    });
    if (!next || seen.has(next.shown.data.id)) break;
    seen.add(next.shown.data.id);
    const child = surfaceOf(next.shown.data)!;
    const f = frameOf(next.placement, picture, child);
    const parentToRoot = here.toRoot;
    centre = toChild(f, centre, child);
    chain.push({ map: next.shown, group: next, scale: here.scale * f.k, toRoot: (p) => parentToRoot(toParent(f, p, child)) });
  }
  return chain;
}

/** How far in the viewer may zoom: until the deepest placed map shows at 4 screen pixels per pixel. */
export function deepestScale(all: StoredWorldMap[], root: StoredWorldMap): number {
  let most = 4;
  const walk = (map: StoredWorldMap, k: number, seen: Set<string>) => {
    const picture = surfaceOf(map.data);
    if (!picture) return;
    for (const g of childGroups(all, map)) {
      if (seen.has(g.shown.data.id)) continue;
      const kk = k * frameOf(g.placement, picture, surfaceOf(g.shown.data)!).k;
      most = Math.max(most, 4 / kk);
      walk(g.shown, kk, new Set([...seen, g.shown.data.id]));
    }
  };
  walk(root, 1, new Set([root.data.id]));
  return most;
}

/** A placed map's frame (seen from `level`) in the root map's pixels: its centre and width, to zoom to it. */
export function groupRect(level: Level, group: ChildGroup): { x: number; y: number; width: number } | null {
  const picture = surfaceOf(level.map.data);
  const child = surfaceOf(group.shown.data);
  if (!picture || !child) return null;
  const f = frameOf(group.placement, picture, child);
  const centre = level.toRoot({ x: f.cx, y: f.cy });
  const edge = level.toRoot(toParent(f, { x: child.width, y: child.height / 2 }, child));
  return { x: centre.x, y: centre.y, width: 2 * Math.hypot(edge.x - centre.x, edge.y - centre.y) };
}

import type { MapDrawing, MapPlacement, MapScale, MapShape } from "@waystone/schema";
import type { View } from "./MapViewer";

/**
 * A map of part of a drawn map (a city on its region's map): the part's frame, the shapes inside it
 * scaled up into a drawing of its own (shapes, not pixels, so they stay sharp), and where the new
 * map sits on its parent, so zooming in there hands over to it.
 */

/** A rectangle on a map, as fractions of it (0 to 1 from the left and the top). */
export interface Frame {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Smallest frame worth a map of its own: 1% of the parent either way. */
const MIN_SIZE = 0.01;
/** The new drawing's width: enough room to draw streets and buildings. */
const DRAWING_WIDTH = 2000;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

function tidy(f: Frame): Frame | null {
  const frame = { x0: clamp01(Math.min(f.x0, f.x1)), y0: clamp01(Math.min(f.y0, f.y1)), x1: clamp01(Math.max(f.x0, f.x1)), y1: clamp01(Math.max(f.y0, f.y1)) };
  return frame.x1 - frame.x0 >= MIN_SIZE && frame.y1 - frame.y0 >= MIN_SIZE ? frame : null;
}

/** The rectangle around an area's outline (`points` as fractions, flat). */
export function frameOfArea(points: readonly number[]): Frame | null {
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  if (!xs.length || !ys.length) return null;
  return tidy({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
}

/** What the viewer shows of the map, as a frame (the part off the map left out). */
export function frameOfView(view: View, viewport: { width: number; height: number }, surface: { width: number; height: number }): Frame | null {
  const toX = (sx: number) => (sx - view.x) / view.scale / surface.width;
  const toY = (sy: number) => (sy - view.y) / view.scale / surface.height;
  return tidy({ x0: toX(0), y0: toY(0), x1: toX(viewport.width), y1: toY(viewport.height) });
}

/** A shape's extent in drawing pixels (generous: a stroke's half-width, a stamp's size). */
function bounds(s: MapShape): [number, number, number, number] {
  if (s.type === "stroke" || s.type === "area") {
    const pad = s.type === "stroke" ? s.width / 2 : 0;
    const xs = s.points.filter((_, i) => i % 2 === 0);
    const ys = s.points.filter((_, i) => i % 2 === 1);
    return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
  }
  if (s.type === "building") return [s.x, s.y, s.x + s.w, s.y + s.h];
  return [s.x - s.size / 2, s.y - s.size / 2, s.x + s.size / 2, s.y + s.size / 2];
}

/**
 * The drawing of a frame of `parent`: its shapes that reach into the frame, moved and scaled up
 * (those running past its edges are cut off by the frame when shown), on the same background.
 * The grid keeps what a square stands for when it can (its squares grow with the shapes).
 */
export function subDrawing(parent: MapDrawing, frame: Frame): MapDrawing {
  const fx = frame.x0 * parent.width;
  const fy = frame.y0 * parent.height;
  const fw = (frame.x1 - frame.x0) * parent.width;
  const fh = (frame.y1 - frame.y0) * parent.height;
  let width = DRAWING_WIDTH;
  let height = Math.round((width * fh) / fw);
  // A tall, narrow frame: keep within the drawing limits (100 to 8000 pixels either way).
  if (height > 8000) {
    height = 8000;
    width = Math.round((height * fw) / fh);
  }
  width = Math.min(8000, Math.max(100, width));
  height = Math.min(8000, Math.max(100, height));
  const k = width / fw;
  const x = (n: number) => Math.round((n - fx) * k * 10) / 10;
  const y = (n: number) => Math.round((n - fy) * k * 10) / 10;
  const move = (pts: readonly number[]) => pts.map((n, i) => (i % 2 === 0 ? x(n) : y(n)));

  const shapes = parent.shapes
    .filter((s) => {
      const [l, t, r, b] = bounds(s);
      return r >= fx && l <= fx + fw && b >= fy && t <= fy + fh;
    })
    .map((s): MapShape => {
      switch (s.type) {
        case "stroke":
          return { ...s, points: move(s.points) as typeof s.points, width: Math.min(1000, Math.max(1, Math.round(s.width * k))) };
        case "area":
          return { ...s, points: move(s.points) as typeof s.points };
        case "building":
          return { ...s, x: x(s.x), y: y(s.y), w: Math.max(1, Math.round(s.w * k)), h: Math.max(1, Math.round(s.h * k)) };
        case "stamp":
          return { ...s, x: x(s.x), y: y(s.y), size: Math.min(2000, Math.max(4, Math.round(s.size * k))) };
      }
    });

  const grid = parent.grid && parent.grid.kind !== "none" ? parent.grid : undefined;
  const gridSize = grid ? Math.round(grid.size * k) : 0;
  return {
    width,
    height,
    background: parent.background,
    ...(grid && gridSize >= 8 && gridSize <= 1000 ? { grid: { ...grid, size: gridSize } } : {}),
    shapes,
  };
}

/** Where the new map sits on its parent: centred on the frame, as wide as it. */
export const subPlacement = (parentId: string, frame: Frame): MapPlacement => ({
  mapId: parentId,
  x: Math.round(((frame.x0 + frame.x1) / 2) * 1e4) / 1e4,
  y: Math.round(((frame.y0 + frame.y1) / 2) * 1e4) / 1e4,
  width: Math.round((frame.x1 - frame.x0) * 1e4) / 1e4,
});

/** The new map's scale: its share of the parent's width. */
export function subScale(parent: MapScale | undefined, frame: Frame): MapScale | undefined {
  if (!parent) return undefined;
  return { unit: parent.unit, width: Number((parent.width * (frame.x1 - frame.x0)).toPrecision(6)) };
}

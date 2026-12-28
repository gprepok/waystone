import type { MapDrawing, MapScale } from "@waystone/schema";

/**
 * Distances on a map (PLANNING.md Phase 3b, M6): a map's scale says how far its width is in the
 * world; measuring a route gives its length, and from that its travel time at the 2024 paces.
 */

export type Unit = MapScale["unit"];
export const UNITS: Unit[] = ["ft", "m", "mi", "km"];

/** The 2024 travel paces: miles an hour, and miles in a day of travel (8 hours). */
export const PACES = { slow: { mph: 2, perDay: 18 }, normal: { mph: 3, perDay: 24 }, fast: { mph: 4, perDay: 30 } } as const;
export type Pace = keyof typeof PACES;

const IN_MILES: Record<Unit, number> = { ft: 1 / 5280, m: 1 / 1609.344, mi: 1, km: 1 / 1.609344 };

export const toMiles = (n: number, unit: Unit) => n * IN_MILES[unit];

/** A drawn map's scale from its grid, when the grid says what a square is ("5 ft", "1 mile", "10 km"). */
export function scaleFromGrid(drawing: MapDrawing | undefined): MapScale | undefined {
  const grid = drawing?.grid;
  if (!drawing || !grid || grid.kind === "none" || !grid.label) return undefined;
  const m = /^\s*([\d.,]+)\s*(ft|feet|foot|m|metres?|meters?|mi|miles?|km|kilometres?|kilometers?)\s*$/i.exec(grid.label);
  if (!m) return undefined;
  const n = Number(m[1]!.replace(",", "."));
  const word = m[2]!.toLowerCase();
  const unit: Unit = word.startsWith("f") ? "ft" : word.startsWith("k") ? "km" : word.startsWith("mi") ? "mi" : "m";
  if (!(n > 0)) return undefined;
  return { unit, width: (drawing.width / grid.size) * n };
}

/** How long a route through points (fractions of the map, flat x, y pairs) is, in the scale's unit. */
export function routeLength(points: number[], surface: { width: number; height: number }, scale: MapScale): number {
  let px = 0;
  for (let i = 2; i + 1 < points.length; i += 2) {
    px += Math.hypot((points[i]! - points[i - 2]!) * surface.width, (points[i + 1]! - points[i - 1]!) * surface.height);
  }
  return (px / surface.width) * scale.width;
}

/** The scale a distance measured between two points sets: `distance` (in `unit`) over that many pixels. */
export function scaleFrom(a: { x: number; y: number }, b: { x: number; y: number }, surface: { width: number; height: number }, distance: number, unit: Unit): MapScale | undefined {
  const px = Math.hypot((b.x - a.x) * surface.width, (b.y - a.y) * surface.height);
  if (px <= 0 || !(distance > 0)) return undefined;
  // Six significant figures: a measured scale is no more precise than a click.
  return { unit, width: Number(((surface.width / px) * distance).toPrecision(6)) };
}

/** A round length for a scale bar (1, 2 or 5 × 10ⁿ) no longer than `most`. */
export function niceLength(most: number): number {
  if (!(most > 0)) return 0;
  const power = 10 ** Math.floor(Math.log10(most));
  for (const step of [5, 2, 1]) if (step * power <= most) return step * power;
  return power;
}

/** Hours of travel, at a pace, for a distance in miles. */
export const travelHours = (miles: number, pace: Pace) => miles / PACES[pace].mph;

/** Days of travel (a day being 8 hours on the road), for a distance in miles. */
export const travelDays = (miles: number, pace: Pace) => miles / PACES[pace].perDay;

/** A length for people: "350 ft", "2.4 mi", "12 km". */
export function formatLength(n: number, unit: Unit, locale?: string): string {
  const digits = n >= 100 ? 0 : n >= 10 ? 1 : 2;
  return `${n.toLocaleString(locale, { maximumFractionDigits: digits })} ${unit}`;
}

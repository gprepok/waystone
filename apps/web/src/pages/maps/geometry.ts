import type { MapDrawing, MapOpening, MapRoom, MapShape, MapWall } from "@waystone/schema";

/**
 * The geometry of drawn shapes (PLANNING.md Phase 3b, M5; interiors and dungeons, #32): where a
 * shape is and how big, moving and scaling it, the outline of a room, walls bent into arcs, and
 * the nearest wall to a point (where a door or window goes, and which way it turns).
 */

export type Box = [left: number, top: number, right: number, bottom: number];
type Point = [number, number];

/** The drawing's unit: a 50-pixel square on a 2000-pixel drawing, or the grid's square. Walls, doors and brushes scale with it. */
export function unitOf(drawing: Pick<MapDrawing, "width" | "grid">): number {
  const g = drawing.grid;
  return g && g.kind !== "none" ? g.size / 50 : drawing.width / 2000;
}

/** How thick a wall is, in units. */
export const WALL_WIDTH = { thin: 5, thick: 12, rock: 18, cave: 14, none: 0 } as const;

const pairs = (flat: readonly number[]): Point[] => {
  const out: Point[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) out.push([flat[i]!, flat[i + 1]!]);
  return out;
};

/** The corners of a room's outline, clockwise from the top (a round room: enough points to look round). */
export function roomOutline(room: Pick<MapRoom, "form" | "x" | "y" | "w" | "h">): Point[] {
  const { x, y, w, h } = room;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const around = (n: number, start: number): Point[] =>
    Array.from({ length: n }, (_, i) => {
      const a = start + (2 * Math.PI * i) / n;
      return [cx + (w / 2) * Math.cos(a), cy + (h / 2) * Math.sin(a)];
    });
  if (room.form === "round") return around(64, -Math.PI / 2);
  // Flat sides facing the grid: an octagon's sides run along it, a hexagon's top and bottom too.
  if (room.form === "octagon") return around(8, -Math.PI / 2 + Math.PI / 8);
  if (room.form === "hexagon") return around(6, 0);
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

/** An arc's centre and radius, from its chord's ends and its bulge (the arc's height over half the chord). */
function arcOf(a: Point, b: Point, bulge: number) {
  const chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const radius = (chord * (1 + bulge * bulge)) / (4 * Math.abs(bulge));
  return { chord, radius };
}

/** The points along an arc from `a` to `b` (both ends included), for hit-testing and snapping. */
export function arcPoints(a: Point, b: Point, bulge: number, steps = 16): Point[] {
  if (!bulge) return [a, b];
  // The arc's top: its height over the chord's middle, to the left of a→b for a positive bulge.
  const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [nx, ny] = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
  const sag = (bulge * len) / 2;
  const top: Point = [mx + nx * sag, my + ny * sag];
  // The circle through a, top and b.
  const ax = a[0], ay = a[1], bx = top[0], by = top[1], cx = b[0], cy = b[1];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return [a, b];
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
  const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  const r = Math.hypot(ax - ux, ay - uy);
  const a0 = Math.atan2(ay - uy, ax - ux);
  const a1 = Math.atan2(by - uy, bx - ux);
  const a2 = Math.atan2(cy - uy, cx - ux);
  // From a to b the way that passes the top: the shorter way round, or else the longer.
  const full = 2 * Math.PI;
  const ccw = (from: number, to: number) => (((to - from) % full) + full) % full;
  const sweep = ccw(a0, a1) < ccw(a0, a2) ? ccw(a0, a2) : ccw(a0, a2) - full;
  return Array.from({ length: steps + 1 }, (_, i) => {
    if (i === 0) return a;
    if (i === steps) return b;
    const t = a0 + (sweep * i) / steps;
    return [ux + r * Math.cos(t), uy + r * Math.sin(t)] as Point;
  });
}

/** A wall's SVG path: straight segments, and arcs where a segment has a bulge. */
export function wallPath(wall: Pick<MapWall, "points" | "bulges">): string {
  const pts = pairs(wall.points);
  if (!pts.length) return "";
  let d = `M ${pts[0]![0]} ${pts[0]![1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!];
    const bulge = wall.bulges?.[i - 1] ?? 0;
    if (!bulge) d += ` L ${b[0]} ${b[1]}`;
    else {
      const { radius } = arcOf(a, b, bulge);
      // A positive bulge bends to the left of a→b: on screen (y down), clockwise.
      d += ` A ${radius.toFixed(1)} ${radius.toFixed(1)} 0 ${Math.abs(bulge) > 1 ? 1 : 0} ${bulge > 0 ? 1 : 0} ${b[0]} ${b[1]}`;
    }
  }
  return d;
}

/** The lines a shape's walls run along (a room's outline, a wall's segments and arcs), for snapping doors to. */
export function wallLines(shape: MapShape): Point[][] {
  if (shape.type === "room") {
    if (shape.wall === "none") return [];
    const o = roomOutline(shape);
    return [[...o, o[0]!]];
  }
  if (shape.type === "wall") {
    const pts = pairs(shape.points);
    const line: Point[] = [];
    for (let i = 1; i < pts.length; i++) {
      const seg = shape.style === "cave" ? [pts[i - 1]!, pts[i]!] : arcPoints(pts[i - 1]!, pts[i]!, shape.bulges?.[i - 1] ?? 0);
      line.push(...(i === 1 ? seg : seg.slice(1)));
    }
    return line.length ? [line] : [];
  }
  return [];
}

export const wallWidthOf = (shape: MapShape): number => (shape.type === "room" ? WALL_WIDTH[shape.wall] : shape.type === "wall" ? WALL_WIDTH[shape.style] : 0);

/** The nearest point on a wall within `reach` of (x, y): where it is, the wall's direction there (degrees), and how thick it is (units). */
export function nearestWall(shapes: readonly MapShape[], x: number, y: number, reach: number): { x: number; y: number; angle: number; width: number } | null {
  let best: { x: number; y: number; angle: number; width: number; d: number } | null = null;
  for (const s of shapes) {
    for (const line of wallLines(s)) {
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1]!, line[i]!];
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const len2 = dx * dx + dy * dy;
        if (!len2) continue;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2));
        const p: Point = [a[0] + t * dx, a[1] + t * dy];
        const d = Math.hypot(x - p[0], y - p[1]);
        if (d <= reach && (!best || d < best.d)) best = { x: p[0], y: p[1], angle: (Math.atan2(dy, dx) * 180) / Math.PI, width: wallWidthOf(s), d };
      }
    }
  }
  if (!best) return null;
  // Doors read the same either way round: keep the angle between -90 and 90.
  let angle = best.angle;
  if (angle > 90) angle -= 180;
  if (angle <= -90) angle += 180;
  return { x: best.x, y: best.y, angle: Math.round(angle * 10) / 10, width: best.width };
}

/** A shape's extent (generous: a stroke's half-width, a rotated stamp's corners). `unit` sizes walls. */
export function shapeBounds(s: MapShape, unit = 1): Box {
  const span = (pts: Point[], pad: number): Box => {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
  };
  switch (s.type) {
    case "stroke":
      return span(pairs(s.points), s.width / 2);
    case "area":
      return span(pairs(s.points), 0);
    case "wall":
      return span(wallLines(s)[0] ?? pairs(s.points), (WALL_WIDTH[s.style] * unit) / 2);
    case "building":
      return [s.x, s.y, s.x + s.w, s.y + s.h];
    case "room": {
      const pad = (WALL_WIDTH[s.wall] * unit) / 2;
      return [s.x - pad, s.y - pad, s.x + s.w + pad, s.y + s.h + pad];
    }
    case "opening": {
      const r = s.width / 2;
      return [s.x - r, s.y - r, s.x + r, s.y + r];
    }
    case "stamp": {
      const r = (s.size / 2) * (s.rotation && s.rotation % 90 ? Math.SQRT2 : 1);
      return [s.x - r, s.y - r, s.x + r, s.y + r];
    }
  }
}

/** A shape moved and scaled: each point through `at`, lengths times `k`. */
export function transformShape(s: MapShape, at: (x: number, y: number) => Point, k = 1): MapShape {
  const move = (pts: readonly number[]) => pairs(pts).flatMap(([x, y]) => at(x, y));
  switch (s.type) {
    case "stroke":
      return { ...s, points: move(s.points) as typeof s.points, width: Math.min(1000, Math.max(1, s.width * k)) };
    case "area":
      return { ...s, points: move(s.points) as typeof s.points };
    case "wall":
      return { ...s, points: move(s.points) as typeof s.points };
    case "building":
    case "room": {
      const [x, y] = at(s.x, s.y);
      return { ...s, x, y, w: Math.max(1, s.w * k), h: Math.max(1, s.h * k) };
    }
    case "opening": {
      const [x, y] = at(s.x, s.y);
      return { ...s, x, y, width: Math.min(2000, Math.max(1, s.width * k)) };
    }
    case "stamp": {
      const [x, y] = at(s.x, s.y);
      return { ...s, x, y, size: Math.min(2000, Math.max(4, s.size * k)) };
    }
  }
}

const tenth = (n: number) => Math.round(n * 10) / 10;

/** A shape moved by (dx, dy). */
export const moveShape = (s: MapShape, dx: number, dy: number): MapShape => transformShape(s, (x, y) => [tenth(x + dx), tenth(y + dy)]);

/** The topmost shape at (x, y): doors and stamps before the rooms they sit in, smaller before bigger. */
export function shapeAt(shapes: readonly MapShape[], x: number, y: number, unit = 1, slack = 0): MapShape | undefined {
  const rank = (s: MapShape) => (s.type === "opening" ? 0 : s.type === "stamp" ? 1 : s.type === "wall" ? 2 : 3);
  const hits = shapes
    .map((s, i) => ({ s, i, b: shapeBounds(s, unit) }))
    .filter(({ b }) => x >= b[0] - slack && x <= b[2] + slack && y >= b[1] - slack && y <= b[3] + slack)
    .filter(({ s }) => s.type !== "wall" || nearestWall([s], x, y, (WALL_WIDTH[s.style] * unit) / 2 + slack + 2))
    .filter(({ s }) => (s.type === "stroke" ? nearStroke(s.points, x, y, s.width / 2 + slack) : true));
  hits.sort((a, b) => rank(a.s) - rank(b.s) || (a.b[2] - a.b[0]) * (a.b[3] - a.b[1]) - (b.b[2] - b.b[0]) * (b.b[3] - b.b[1]) || b.i - a.i);
  return hits[0]?.s;
}

function nearStroke(points: readonly number[], x: number, y: number, reach: number): boolean {
  const pts = pairs(points);
  if (pts.length === 1) return Math.hypot(x - pts[0]![0], y - pts[0]![1]) <= reach;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2));
    if (Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) <= reach) return true;
  }
  return false;
}

/** `n` to the nearest multiple of `step` (unchanged without one). */
export const snapTo = (n: number, step: number | undefined) => (step ? Math.round(n / step) * step : n);

/** Turn a shape by `degrees` about its centre: stamps and openings turn; a square room swaps its sides. */
export function rotateShape(s: MapShape, degrees: number): MapShape {
  const turn = (r = 0) => {
    let a = (r + degrees) % 360;
    if (a > 180) a -= 360;
    if (a <= -180) a += 360;
    return Math.round(a * 10) / 10;
  };
  if (s.type === "stamp" || s.type === "opening") return { ...s, rotation: turn(s.rotation) };
  if ((s.type === "room" || s.type === "building") && Math.abs(degrees % 180) === 90) {
    const cx = s.x + s.w / 2;
    const cy = s.y + s.h / 2;
    return { ...s, x: tenth(cx - s.h / 2), y: tenth(cy - s.w / 2), w: s.h, h: s.w };
  }
  return s;
}

/** Whether the shape can be turned freely (with the handle), not only a quarter at a time. */
export const freelyTurns = (s: MapShape): s is Extract<MapShape, { rotation?: number }> & (MapOpening | Extract<MapShape, { type: "stamp" }>) =>
  s.type === "stamp" || s.type === "opening";

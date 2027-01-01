import type { MapDrawing, MapOpening, MapRoom, MapShape, MapStamp, MapStroke } from "@waystone/schema";
import { cn } from "@waystone/ui";
import { type PointerEvent, type ReactNode, useId, useMemo } from "react";
import { WALL_WIDTH, nearestWall, roomOutline, unitOf, wallPath } from "./geometry";

/**
 * Drawn maps (PLANNING.md Phase 3b, M5), as SVG: terrain painted with brushes, paths smoothed
 * through the points they were drawn with, buildings, areas and stamps; and inside buildings and
 * dungeons (#32), rooms with their floors and walls, walls straight or curved, doors and windows
 * cutting them, furniture. A grid on top. Shapes, not pixels: sharp at any zoom, and every one can
 * still be changed or rubbed out.
 */

export const STROKE_STYLES = {
  land: { color: "#e3d3b1", pattern: null, cap: "round" },
  water: { color: "#8fb0c4", pattern: null, cap: "round" },
  forest: { color: "#a9bb8a", pattern: "forest", cap: "round" },
  hills: { color: "#d8c49a", pattern: "hills", cap: "round" },
  swamp: { color: "#a3ad84", pattern: "swamp", cap: "round" },
  road: { color: "#8a6d4b", pattern: null, cap: "round" },
  river: { color: "#6d8ea3", pattern: null, cap: "round" },
  wall: { color: "#4a3a2a", pattern: null, cap: "square" },
} as const;
export type StrokeStyle = keyof typeof STROKE_STYLES;
export const TERRAIN: StrokeStyle[] = ["land", "water", "forest", "hills", "swamp"];
export const PATHS: StrokeStyle[] = ["road", "river", "wall"];
export const STAMPS: MapStamp["stamp"][] = ["tree", "tower", "house", "castle", "temple", "ruins", "camp", "cave", "bridge", "rocks", "ship", "mountain", "waves"];
export const FURNITURE: MapStamp["stamp"][] = [
  "table", "round-table", "chair", "bench", "bed", "chest", "barrel", "crate", "bookcase", "wardrobe", "fireplace",
  "rug", "counter", "stairs", "spiral-stairs", "ladder", "trapdoor", "pillar", "statue", "well", "fountain",
]; // prettier-ignore
export const DUNGEON: MapStamp["stamp"][] = ["altar", "sarcophagus", "brazier", "torch", "lever", "cage", "pit", "spikes", "web", "bones", "rubble", "trap"];

/** A smooth curve through the points (flat x, y pairs): Catmull-Rom, as cubic Béziers. */
export function smoothPath(points: number[], closed = false): string {
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < points.length; i += 2) pts.push([points[i]!, points[i + 1]!]);
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0]![0]} ${pts[0]![1]} l 0.01 0`;
  const at = (i: number) => (closed ? pts[(i + pts.length) % pts.length]! : pts[Math.max(0, Math.min(pts.length - 1, i))]!);
  let d = `M ${pts[0]![0].toFixed(1)} ${pts[0]![1].toFixed(1)}`;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0]!.toFixed(1)} ${c1[1]!.toFixed(1)} ${c2[0]!.toFixed(1)} ${c2[1]!.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return closed ? `${d} Z` : d;
}

/** The points of a freehand stroke, keeping one only once the pointer has moved `min` away. */
export function addPoint(points: MapStroke["points"], x: number, y: number, min: number): MapStroke["points"] {
  const n = points.length;
  if (n >= 2 && Math.hypot(x - points[n - 2]!, y - points[n - 1]!) < min) return points;
  return [...points, Math.round(x * 10) / 10, Math.round(y * 10) / 10] as MapStroke["points"];
}

/** The grid's lines, as one path. */
export function gridPath(width: number, height: number, kind: "none" | "squares" | "hexes", size: number): string {
  if (kind === "none" || size < 4) return "";
  let d = "";
  if (kind === "squares") {
    for (let x = 0; x <= width; x += size) d += `M ${x} 0 V ${height} `;
    for (let y = 0; y <= height; y += size) d += `M 0 ${y} H ${width} `;
    return d;
  }
  // Flat-topped hexes, `size` across.
  const r = size / 2;
  const h = Math.sqrt(3) * r;
  for (let col = 0; col * 1.5 * r <= width + r; col++) {
    for (let row = 0; row * h <= height + h; row++) {
      const cx = col * 1.5 * r;
      const cy = row * h + (col % 2 ? h / 2 : 0);
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        d += `${k ? "L" : "M"} ${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)} `;
      }
      d += "Z ";
    }
  }
  return d;
}

/** A stamp's drawing, 40 units across, centred on 0, 0. */
function Stamp({ stamp }: { stamp: MapStamp["stamp"] }) {
  const ink = { stroke: "#4a3a2a", strokeWidth: 2, strokeLinejoin: "round" as const };
  switch (stamp) {
    case "tree":
      return (
        <g {...ink}>
          <path d="M 0 18 V 8" fill="none" />
          <circle cx="0" cy="-4" r="13" fill="#8fa86f" />
          <circle cx="-7" cy="2" r="8" fill="#9bb07f" />
          <circle cx="7" cy="1" r="8" fill="#9bb07f" />
        </g>
      );
    case "tower":
      return (
        <g {...ink}>
          <circle r="17" fill="#d8c4a0" strokeWidth={3} />
          <circle r="7" fill="#ffc966" />
        </g>
      );
    case "house":
      return (
        <g {...ink}>
          <path d="M -15 -2 L 0 -16 L 15 -2 Z" fill="#b89a6a" />
          <rect x="-12" y="-2" width="24" height="18" fill="#c9a97c" />
          <rect x="-3" y="6" width="6" height="10" fill="#8a6d4b" />
        </g>
      );
    case "rocks":
      return (
        <g {...ink} fill="#b8a78a">
          <path d="M -16 10 L -10 -4 L -2 -6 L 2 6 L -6 12 Z" />
          <path d="M 2 8 L 8 -8 L 16 -2 L 15 10 Z" />
        </g>
      );
    case "ship":
      return (
        <g {...ink}>
          <path d="M -18 4 L 18 4 L 12 14 L -12 14 Z" fill="#7a5d3e" />
          <path d="M 0 4 V -18 L 14 -2 Z" fill="#efe4cc" strokeWidth={1.5} />
        </g>
      );
    case "mountain":
      return (
        <g {...ink}>
          <path d="M -20 16 L -4 -16 L 12 16 Z" fill="#cdb98e" />
          <path d="M -4 -16 L -10 -4 L -4 -6 L 0 -2 Z" fill="#efe4cc" strokeWidth={1} />
          <path d="M 4 16 L 14 -2 L 22 16" fill="#d8c49a" />
        </g>
      );
    case "bridge":
      return (
        <g {...ink}>
          <path d="M -19 12 Q 0 -6 19 12" fill="none" />
          <path d="M -20 -4 H 20 V 1 H -20 Z" fill="#b89a6a" />
          <path d="M -20 -11 H 20 M -15 -11 V -4 M -5 -11 V -4 M 5 -11 V -4 M 15 -11 V -4" fill="none" strokeWidth={1.5} />
        </g>
      );
    case "cave":
      return (
        <g {...ink}>
          <path d="M -20 14 Q -17 -10 -4 -14 Q 12 -15 20 14 Z" fill="#b8a78a" />
          <path d="M -8 14 Q -9 0 0 -2 Q 8 -1 8 14 Z" fill="#3a2e22" />
        </g>
      );
    case "castle":
      return (
        <g {...ink}>
          <path d="M -12 -4 H 12 V 16 H -12 Z" fill="#d8c4a0" />
          <path d="M -20 -12 H -11 V 16 H -20 Z M 11 -12 H 20 V 16 H 11 Z" fill="#cdb98e" />
          <path d="M -20 -12 V -16 H -17 V -12 M -14 -12 V -16 H -11 V -12 M 11 -12 V -16 H 14 V -12 M 17 -12 V -16 H 20 V -12" fill="none" strokeWidth={1.5} />
          <path d="M -4 16 V 8 Q 0 3 4 8 V 16 Z" fill="#5a4630" />
        </g>
      );
    case "ruins":
      return (
        <g {...ink}>
          <path d="M -16 16 V -8 L -13 -11 L -10 -7 V 16 Z" fill="#cdb98e" />
          <path d="M -3 16 V 4 L 0 2 L 3 5 V 16 Z" fill="#cdb98e" />
          <path d="M 9 16 V -14 H 15 V -4 L 12 -1 V 16 Z" fill="#cdb98e" />
          <path d="M -20 16 H 20" fill="none" />
          <path d="M 3 14 L 7 11 L 9 15 Z M -9 15 L -6 12 L -4 15 Z" fill="#b8a78a" strokeWidth={1.2} />
        </g>
      );
    case "temple":
      return (
        <g {...ink}>
          <path d="M -19 -6 L 0 -17 L 19 -6 Z" fill="#d8c4a0" />
          <path d="M -16 -6 H 16 V -3 H -16 Z" fill="#cdb98e" />
          <path d="M -14 -3 V 12 M -5 -3 V 12 M 5 -3 V 12 M 14 -3 V 12" fill="none" strokeWidth={2.5} />
          <path d="M -19 12 H 19 V 16 H -19 Z" fill="#cdb98e" />
        </g>
      );
    case "camp":
      return (
        <g {...ink}>
          <path d="M -17 14 L 0 -13 L 17 14 Z" fill="#c9a97c" />
          <path d="M -5 14 L 0 2 L 5 14 Z" fill="#6b5238" />
          <path d="M 0 -13 V -19 L 7 -17 L 0 -15" fill="#c0574a" strokeWidth={1.5} />
        </g>
      );
    case "table":
      return (
        <g {...ink}>
          <rect x="-18" y="-10" width="36" height="20" rx="1.5" fill="#b08656" />
          <path d="M -18 -3 H 18 M -18 4 H 18" fill="none" stroke="#8a6a44" strokeWidth={0.8} />
        </g>
      );
    case "round-table":
      return (
        <g {...ink}>
          <circle r="15" fill="#b08656" />
          <circle r="9" fill="none" stroke="#8a6a44" strokeWidth={0.8} />
        </g>
      );
    case "chair":
      return (
        <g {...ink}>
          <rect x="-8" y="-6" width="16" height="14" rx="1.5" fill="#9d7547" />
          <rect x="-8" y="-10" width="16" height="4" fill="#7a5a36" />
        </g>
      );
    case "bench":
      return (
        <g {...ink}>
          <rect x="-19" y="-5" width="38" height="10" rx="1.5" fill="#9d7547" />
        </g>
      );
    case "bed":
      return (
        <g {...ink}>
          <rect x="-11" y="-18" width="22" height="36" rx="2" fill="#6b7fa8" />
          <rect x="-9" y="-16" width="18" height="8" rx="2" fill="#f4f1e8" strokeWidth={1.2} />
          <path d="M -11 -4 H 11" fill="none" strokeWidth={1.2} />
        </g>
      );
    case "chest":
      return (
        <g {...ink}>
          <rect x="-14" y="-9" width="28" height="18" rx="1.5" fill="#8a6a44" />
          <path d="M -14 -3 H 14" fill="none" stroke="#e0b84c" strokeWidth={2} />
          <rect x="-2.5" y="-5" width="5" height="5" fill="#e0b84c" strokeWidth={1} />
        </g>
      );
    case "barrel":
      return (
        <g {...ink}>
          <circle r="13" fill="#9d7547" />
          <circle r="8" fill="none" strokeWidth={1.2} />
          <circle r="2" fill="#4a3a2a" strokeWidth={0} />
        </g>
      );
    case "crate":
      return (
        <g {...ink}>
          <rect x="-13" y="-13" width="26" height="26" fill="#b08656" />
          <path d="M -13 -13 L 13 13 M 13 -13 L -13 13" fill="none" strokeWidth={1.2} />
        </g>
      );
    case "bookcase":
      return (
        <g {...ink}>
          <rect x="-19" y="-7" width="38" height="14" fill="#6e4f30" />
          <path d="M -15 -5 V 5 M -11 -5 V 5 M -6 -5 V 5 M -1 -5 V 5 M 4 -5 V 5 M 9 -5 V 5 M 14 -5 V 5" fill="none" stroke="#d8c4a0" strokeWidth={2.2} />
        </g>
      );
    case "wardrobe":
      return (
        <g {...ink}>
          <rect x="-16" y="-10" width="32" height="20" fill="#7a5a36" />
          <path d="M 0 -10 V 10" fill="none" strokeWidth={1.2} />
          <circle cx="-3" cy="0" r="1.2" fill="#e0b84c" strokeWidth={0} />
          <circle cx="3" cy="0" r="1.2" fill="#e0b84c" strokeWidth={0} />
        </g>
      );
    case "fireplace":
      return (
        <g {...ink}>
          <rect x="-19" y="-10" width="38" height="20" fill="#8d887b" />
          <rect x="-12" y="-4" width="24" height="14" fill="#3a3030" />
          <path d="M -7 10 Q -5 -2 0 4 Q 4 -4 7 10 Z" fill="#ff9d5c" stroke="#c0574a" strokeWidth={1} />
        </g>
      );
    case "rug":
      return (
        <g {...ink}>
          <rect x="-19" y="-13" width="38" height="26" rx="2" fill="#8b3a3a" />
          <rect x="-15" y="-9" width="30" height="18" fill="none" stroke="#e0b84c" strokeWidth={1.2} />
        </g>
      );
    case "counter":
      return (
        <g {...ink}>
          <rect x="-20" y="-6" width="40" height="12" fill="#8a6a44" />
          <path d="M -20 -1 H 20" fill="none" stroke="#6e4f30" strokeWidth={1} />
        </g>
      );
    case "stairs":
      return (
        <g {...ink}>
          <rect x="-12" y="-19" width="24" height="38" fill="#d8cdb8" />
          <path d="M -12 -13 H 12 M -12 -7 H 12 M -12 -1 H 12 M -12 5 H 12 M -12 11 H 12" fill="none" strokeWidth={1.2} />
          <path d="M 0 15 V -15 M -4 -11 L 0 -15 L 4 -11" fill="none" strokeWidth={1.6} />
        </g>
      );
    case "spiral-stairs":
      return (
        <g {...ink}>
          <circle r="18" fill="#d8cdb8" />
          {Array.from({ length: 10 }, (_, i) => {
            const a = (i * 2 * Math.PI) / 10;
            return <path key={i} d={`M ${(4 * Math.cos(a)).toFixed(1)} ${(4 * Math.sin(a)).toFixed(1)} L ${(18 * Math.cos(a)).toFixed(1)} ${(18 * Math.sin(a)).toFixed(1)}`} fill="none" strokeWidth={1.2} />;
          })}
          <circle r="4" fill="#8d887b" />
          <path d="M 11 -8 A 14 14 0 0 1 11 8" fill="none" strokeWidth={1.6} />
          <path d="M 7 6 L 11 8 L 13 4" fill="none" strokeWidth={1.6} />
        </g>
      );
    case "ladder":
      return (
        <g {...ink}>
          <path d="M -6 -18 V 18 M 6 -18 V 18" fill="none" stroke="#7a5a36" strokeWidth={3} />
          <path d="M -6 -12 H 6 M -6 -4 H 6 M -6 4 H 6 M -6 12 H 6" fill="none" stroke="#7a5a36" strokeWidth={2} />
        </g>
      );
    case "trapdoor":
      return (
        <g {...ink}>
          <rect x="-13" y="-13" width="26" height="26" fill="#9d7547" />
          <path d="M -13 -4 H 13 M -13 5 H 13" fill="none" strokeWidth={1} />
          <circle cx="0" cy="9" r="3" fill="none" stroke="#5a4630" strokeWidth={1.6} />
        </g>
      );
    case "pillar":
      return (
        <g {...ink}>
          <circle r="13" fill="#a9a497" />
          <circle r="9" fill="#bdb8aa" strokeWidth={1} />
        </g>
      );
    case "statue":
      return (
        <g {...ink}>
          <rect x="-15" y="-15" width="30" height="30" fill="#a9a497" />
          <circle cy="-3" r="5" fill="#d8d3c6" />
          <path d="M -8 10 Q 0 0 8 10 Z" fill="#d8d3c6" />
        </g>
      );
    case "well":
      return (
        <g {...ink}>
          <circle r="15" fill="#a9a497" strokeWidth={2.5} />
          <circle r="9" fill="#2f4b5e" />
        </g>
      );
    case "fountain":
      return (
        <g {...ink}>
          <circle r="19" fill="#a9a497" />
          <circle r="15" fill="#8fb0c4" strokeWidth={1.2} />
          <circle r="5" fill="#a9a497" />
          <circle r="9" fill="none" stroke="#f4f1e8" strokeWidth={1} strokeDasharray="3 3" />
        </g>
      );
    case "altar":
      return (
        <g {...ink}>
          <rect x="-17" y="-9" width="34" height="18" fill="#8d887b" />
          <rect x="-13" y="-5" width="26" height="10" fill="none" strokeWidth={1} />
          <circle cx="-10" cy="0" r="2" fill="#ffc966" strokeWidth={0.8} />
          <circle cx="10" cy="0" r="2" fill="#ffc966" strokeWidth={0.8} />
        </g>
      );
    case "sarcophagus":
      return (
        <g {...ink}>
          <path d="M -8 -19 H 8 L 11 -8 L 8 19 H -8 L -11 -8 Z" fill="#a9a497" />
          <path d="M 0 -12 V 8 M -5 -5 H 5" fill="none" strokeWidth={1.4} />
        </g>
      );
    case "brazier":
      return (
        <g {...ink}>
          <circle r="11" fill="#4a4a52" />
          <path d="M -6 4 Q -4 -8 0 -2 Q 3 -10 6 4 Q 0 8 -6 4 Z" fill="#ff9d5c" stroke="#c0574a" strokeWidth={1} />
        </g>
      );
    case "torch":
      return (
        <g {...ink}>
          <rect x="-3" y="-2" width="6" height="12" fill="#6e4f30" strokeWidth={1.2} />
          <path d="M -5 -2 Q -4 -14 0 -8 Q 3 -16 5 -2 Z" fill="#ffc966" stroke="#c0574a" strokeWidth={1} />
        </g>
      );
    case "lever":
      return (
        <g {...ink}>
          <rect x="-9" y="4" width="18" height="8" fill="#6d6a75" />
          <path d="M 0 8 L 9 -12" fill="none" strokeWidth={2.5} />
          <circle cx="9" cy="-12" r="3.5" fill="#c0574a" />
        </g>
      );
    case "cage":
      return (
        <g {...ink}>
          <rect x="-14" y="-14" width="28" height="28" fill="none" strokeWidth={2.5} />
          <path d="M -7 -14 V 14 M 0 -14 V 14 M 7 -14 V 14" fill="none" strokeWidth={1.6} />
        </g>
      );
    case "pit":
      return (
        <g {...ink}>
          <ellipse rx="18" ry="14" fill="#2a2420" />
          <ellipse rx="11" ry="8" fill="#14110f" strokeWidth={0} />
        </g>
      );
    case "spikes":
      return (
        <g {...ink} fill="#8d887b" strokeWidth={1}>
          {[-12, 0, 12].flatMap((x) => [-12, 0, 12].map((y) => <path key={`${x},${y}`} d={`M ${x - 4} ${y + 4} L ${x} ${y - 5} L ${x + 4} ${y + 4} Z`} />))}
        </g>
      );
    case "web":
      return (
        <g fill="none" stroke="#9a958a" strokeWidth={1.3}>
          <path d="M -19 -19 L 19 19 M 19 -19 L -19 19 M 0 -20 V 20 M -20 0 H 20" />
          <path d="M -6 0 L 0 -6 L 6 0 L 0 6 Z M -12 0 L 0 -12 L 12 0 L 0 12 Z" />
        </g>
      );
    case "bones":
      return (
        <g {...ink} fill="#efe7d6" strokeWidth={1.2}>
          <circle cx="-6" cy="-6" r="6" />
          <circle cx="-8" cy="-7" r="1.3" fill="#4a3a2a" strokeWidth={0} />
          <circle cx="-4" cy="-7" r="1.3" fill="#4a3a2a" strokeWidth={0} />
          <path d="M 0 6 L 14 0 M -2 12 L 14 12" strokeWidth={4.5} stroke="#4a3a2a" strokeLinecap="round" />
          <path d="M 0 6 L 14 0 M -2 12 L 14 12" strokeWidth={2.5} stroke="#efe7d6" strokeLinecap="round" fill="none" />
        </g>
      );
    case "rubble":
      return (
        <g {...ink} fill="#a9a497" strokeWidth={1.2}>
          <path d="M -16 6 L -10 -4 L -2 0 L -4 10 Z" />
          <path d="M 0 -8 L 8 -12 L 14 -4 L 6 2 Z" />
          <path d="M 4 8 L 12 4 L 16 12 L 8 16 Z" />
          <circle cx="-8" cy="-12" r="3" />
        </g>
      );
    case "trap":
      return (
        <g>
          <rect x="-18" y="-18" width="36" height="36" fill="rgb(255 107 129 / 0.22)" stroke="#d9455f" strokeWidth={2} strokeDasharray="5 3" />
          <path d="M 0 -11 L 11 9 H -11 Z" fill="none" stroke="#d9455f" strokeWidth={2.5} strokeLinejoin="round" />
          <path d="M 0 -3 V 3" stroke="#d9455f" strokeWidth={2.5} />
          <circle cy="6.5" r="1.4" fill="#d9455f" />
        </g>
      );
    case "waves":
      // Crests only, in a deeper blue: detail on the water terrain, which shows through.
      return (
        <g fill="none" stroke="#4f7a93" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M -20 -4 q 5 -7 10 0 q 5 -7 10 0 q 5 -7 10 0 q 5 -7 10 0" />
          <path d="M -15 9 q 5 -7 10 0 q 5 -7 10 0 q 5 -7 10 0" />
        </g>
      );
  }
}

/** A stamp on its own, filling a small box: for the tool panel. */
export function StampIcon({ stamp }: { stamp: MapStamp["stamp"] }) {
  return (
    <svg viewBox="-22 -22 44 44" aria-hidden className="size-6 shrink-0">
      <Stamp stamp={stamp} />
    </svg>
  );
}

export const FLOORS = {
  wood: "#c49a68",
  flagstone: "#b4ae9f",
  tiles: "#d9d2c3",
  dirt: "#a08866",
  carpet: "#8b3a3a",
  water: "#6d9bbf",
  lava: "#d8572a",
  rubble: "#b3a68f",
  none: "transparent",
} as const;
export type Floor = keyof typeof FLOORS;

/** Walls' ink: dark timber and plaster, or rock. */
const WALL_INK = { thin: "#2b2118", thick: "#2b2118", rock: "#15151a", cave: "#2a241e", none: "transparent" } as const;

type ShapePick = Record<string, unknown>;

/** One drawn shape. With `onPick`, a click on it picks it (the eraser). `part`: a room's floor or its wall (drawn in separate layers, so rooms side by side share walls). */
export function ShapeView({
  shape,
  ids,
  unit = 1,
  onPick,
  part,
  cut,
  onDark = false,
}: {
  shape: MapShape;
  ids: Record<string, string>;
  unit?: number;
  onPick?: (id: string) => void;
  part?: "floor" | "wall";
  /** How thick the wall under a door is, to cut it. */
  cut?: number;
  /** On a dark background (stone): walls standing on it are drawn light, to show. */
  onDark?: boolean;
}) {
  const pick: ShapePick = onPick
    ? {
        onPointerDown: (e: PointerEvent) => {
          e.stopPropagation();
          onPick(shape.id);
        },
        style: { cursor: "pointer" },
        "data-shape": shape.id,
      }
    : { "data-shape": shape.id };
  if (shape.visibility === "dm") pick.opacity = 0.5;
  if (shape.type === "stroke") return <StrokeView stroke={shape} ids={ids} pick={pick} />;
  if (shape.type === "area") return <path d={smoothPath(shape.points, true)} fill="rgb(141 107 255 / 0.14)" stroke="#6b4fd8" strokeWidth={3} strokeDasharray="10 7" {...pick} />;
  if (shape.type === "building") return <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} fill="#c9a97c" stroke="#5a4530" strokeWidth={2.5} {...pick} />;
  if (shape.type === "room") return <RoomView room={shape} ids={ids} unit={unit} part={part ?? "floor"} pick={pick} />;
  if (shape.type === "wall") {
    const d = shape.style === "cave" ? smoothPath(shape.points) : wallPath(shape);
    return <path d={d} fill="none" stroke={onDark ? "#8f897c" : WALL_INK[shape.style]} strokeWidth={WALL_WIDTH[shape.style] * unit} strokeLinecap={shape.style === "cave" ? "round" : "square"} strokeLinejoin="round" {...pick} />;
  }
  if (shape.type === "opening") return <OpeningView opening={shape} unit={unit} cut={cut ?? WALL_WIDTH.thin * unit} pick={pick} />;
  return (
    <g transform={`translate(${shape.x} ${shape.y})${shape.rotation ? ` rotate(${shape.rotation})` : ""} scale(${shape.size / 40})`} {...pick}>
      <Stamp stamp={shape.stamp} />
    </g>
  );
}

function roomD(room: MapRoom): string {
  const pts = roomOutline(room);
  return `M ${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(" L ")} Z`;
}

function RoomView({ room, ids, unit, part, pick }: { room: MapRoom; ids: Record<string, string>; unit: number; part: "floor" | "wall"; pick: ShapePick }) {
  const d = roomD(room);
  if (part === "wall") {
    if (room.wall === "none") return null;
    return <path d={d} fill="none" stroke={WALL_INK[room.wall]} strokeWidth={WALL_WIDTH[room.wall] * unit} strokeLinejoin="miter" {...pick} />;
  }
  if (room.floor === "none") return <path d={d} fill="transparent" {...pick} />;
  return (
    <g {...pick}>
      <path d={d} fill={FLOORS[room.floor]} />
      <path d={d} fill={`url(#${ids[`floor-${room.floor}`]})`} />
    </g>
  );
}

/** A door, window or opening along its wall: it cuts the wall (`cut` thick), then draws itself across the gap. */
function OpeningView({ opening, unit, cut, pick }: { opening: MapOpening; unit: number; cut: number; pick: ShapePick }) {
  const w = opening.width;
  const half = w / 2;
  const t = Math.max(cut, 3 * unit);
  const leaf = Math.max(2, t * 0.55);
  const ink = { stroke: "#2b2118", strokeWidth: Math.max(1, unit * 1.2) };
  const gap = <rect x={-half} y={-t / 2 - 1} width={w} height={t + 2} fill="#ddd2bb" />;
  const jambs = <path d={`M ${-half} ${-t / 2} V ${t / 2} M ${half} ${-t / 2} V ${t / 2}`} {...ink} fill="none" />;
  let body: ReactNode = null;
  switch (opening.kind) {
    case "door":
      body = <rect x={-half} y={-leaf / 2} width={w} height={leaf} fill="#a07a4a" {...ink} />;
      break;
    case "double":
      body = (
        <>
          <rect x={-half} y={-leaf / 2} width={half} height={leaf} fill="#a07a4a" {...ink} />
          <rect x={0} y={-leaf / 2} width={half} height={leaf} fill="#a07a4a" {...ink} />
        </>
      );
      break;
    case "open":
      body = (
        <>
          <rect x={-half} y={-w + leaf / 2} width={leaf} height={w - leaf / 2} fill="#a07a4a" {...ink} />
          <path d={`M ${-half + leaf} ${-w + leaf / 2} A ${w - leaf} ${w - leaf} 0 0 1 ${half} ${t / 2 - t / 2}`} fill="none" {...ink} strokeDasharray={`${3 * unit} ${3 * unit}`} />
        </>
      );
      break;
    case "locked":
      body = (
        <>
          <rect x={-half} y={-leaf / 2} width={w} height={leaf} fill="#a07a4a" {...ink} />
          <circle r={Math.max(2, leaf * 0.45)} fill="#e0b84c" {...ink} />
        </>
      );
      break;
    case "portcullis":
      body = <path d={Array.from({ length: 5 }, (_, i) => `M ${-half + (w * (i + 0.5)) / 5} ${-t / 2} V ${t / 2}`).join(" ")} {...ink} strokeWidth={Math.max(1.5, unit * 2)} fill="none" />;
      break;
    case "secret":
      body = (
        <>
          <rect x={-half} y={-t / 2} width={w} height={t} fill="rgb(165 133 255 / 0.3)" stroke="#7957ee" strokeWidth={Math.max(1, unit * 1.2)} strokeDasharray={`${3 * unit} ${2 * unit}`} />
          <text y={t * 0.3} fontSize={t * 0.9} textAnchor="middle" fill="#4b2fc0" fontWeight={700} fontFamily="Alegreya Sans, sans-serif">
            S
          </text>
        </>
      );
      break;
    case "window":
      body = <rect x={-half} y={-leaf / 2} width={w} height={leaf} fill="#cfe3ee" {...ink} />;
      break;
    case "slit":
      body = (
        <>
          <rect x={-half} y={-t / 2} width={w} height={t} fill="#2b2118" />
          <rect x={-w * 0.08} y={-t / 2} width={w * 0.16} height={t} fill="#ddd2bb" />
        </>
      );
      break;
    case "arch":
      body = null;
      break;
  }
  return (
    <g transform={`translate(${opening.x} ${opening.y})${opening.rotation ? ` rotate(${opening.rotation})` : ""}`} {...pick}>
      {opening.kind !== "slit" && gap}
      {opening.kind !== "slit" && jambs}
      {body}
    </g>
  );
}

function StrokeView({ stroke, ids, pick }: { stroke: MapStroke; ids: Record<string, string>; pick: ShapePick }) {
  const style = STROKE_STYLES[stroke.style as StrokeStyle];
  const d = smoothPath(stroke.points);
  const common = { d, fill: "none", strokeWidth: stroke.width, strokeLinecap: style.cap, strokeLinejoin: "round" as const };
  return (
    <g {...pick}>
      <path {...common} stroke={style.color} />
      {style.pattern && <path {...common} stroke={`url(#${ids[style.pattern]})`} />}
    </g>
  );
}

/** The patterns terrain brushes and floors are painted with: trees, hills, reeds; planks, flagstones, tiles… Their ids are unique per drawing. */
function Patterns({ ids, unit }: { ids: Record<string, string>; unit: number }) {
  const floor = (name: Floor, w: number, h: number, children: ReactNode) => (
    <pattern id={ids[`floor-${name}`]} width={w} height={h} patternUnits="userSpaceOnUse" patternTransform={`scale(${unit})`}>
      {children}
    </pattern>
  );
  return (
    <defs>
      <pattern id={ids.forest} width="34" height="30" patternUnits="userSpaceOnUse">
        <g stroke="#5e7447" strokeWidth="1.5" fill="#8fa86f">
          <circle cx="9" cy="9" r="7" />
          <circle cx="26" cy="22" r="7" />
        </g>
      </pattern>
      <pattern id={ids.hills} width="44" height="30" patternUnits="userSpaceOnUse">
        <path d="M 4 22 q 10 -16 20 0 M 24 10 q 8 -12 16 0" fill="none" stroke="#8a6d4b" strokeWidth="2" strokeLinecap="round" />
      </pattern>
      <pattern id={ids.swamp} width="30" height="24" patternUnits="userSpaceOnUse">
        <path d="M 6 18 v -8 M 10 18 v -11 M 14 18 v -7 M 20 8 h 6" fill="none" stroke="#5e6a45" strokeWidth="1.5" strokeLinecap="round" />
      </pattern>
      {floor("wood", 50, 14, <path d="M 0 14 H 50 M 28 0 V 14" stroke="#a97f50" strokeWidth="1.2" fill="none" />)}
      {floor("flagstone", 50, 50, <path d="M 0 25 H 50 M 25 0 V 25 M 12 25 V 50 M 0 0 H 50 V 50" stroke="#948e80" strokeWidth="1.4" fill="none" />)}
      {floor("tiles", 25, 25, <path d="M 0 0 H 12.5 V 12.5 H 0 Z M 12.5 12.5 H 25 V 25 H 12.5 Z" fill="#bdb4a2" />)}
      {floor("dirt", 30, 30, <path d="M 6 8 h 1.5 M 20 4 h 1 M 14 20 h 2 M 26 24 h 1 M 4 26 h 1.5" stroke="#86704f" strokeWidth="1.6" strokeLinecap="round" fill="none" />)}
      {floor("carpet", 20, 20, <path d="M 0 10 L 10 0 L 20 10 L 10 20 Z" fill="none" stroke="#a24848" strokeWidth="1" />)}
      {floor("water", 40, 24, <path d="M 2 14 q 5 -6 10 0 q 5 -6 10 0" fill="none" stroke="#4f7a93" strokeWidth="1.6" strokeLinecap="round" />)}
      {floor("lava", 40, 40, <path d="M 0 18 L 12 14 L 20 22 L 32 16 L 40 20 M 14 0 L 18 14 M 26 40 L 24 22" fill="none" stroke="#8e2f12" strokeWidth="2" strokeLinejoin="round" />)}
      {floor("rubble", 36, 36, <path d="M 4 8 l 6 -3 l 3 5 l -5 3 Z M 20 22 l 7 -2 l 2 6 l -6 2 Z M 24 4 l 4 1 l -1 4 l -4 -1 Z" fill="#948a74" stroke="#6e6656" strokeWidth="0.8" />)}
      {floor("none", 10, 10, null)}
    </defs>
  );
}

export function useShapeIds(): Record<string, string> {
  const base = useId().replace(/[^A-Za-z0-9_-]/g, "");
  return {
    forest: `${base}-forest`,
    hills: `${base}-hills`,
    swamp: `${base}-swamp`,
    ...Object.fromEntries(Object.keys(FLOORS).map((f) => [`floor-${f}`, `${base}-floor-${f}`])),
  };
}

/** The layer a shape is drawn in: terrain and outdoor shapes, then rooms' floors, walls, doors, and stamps on top. */
const layerOf = (s: MapShape) => (s.type === "room" || s.type === "wall" ? 1 : s.type === "opening" ? 3 : s.type === "stamp" ? 4 : 0);

/** A drawn map, filling its box (which has the drawing's shape). */
export function DrawingView({
  drawing,
  className,
  onPick,
  extra,
  title,
  asPlayers = false,
  overlay,
}: {
  drawing: MapDrawing;
  className?: string;
  /** Makes each shape clickable (the eraser). */
  onPick?: (id: string) => void;
  /** Drawn on top: the stroke being drawn. */
  extra?: MapShape | null;
  title?: string;
  /** Leave out DM-only shapes (secret doors, traps), as players see the map. */
  asPlayers?: boolean;
  /** Drawn over everything, in the drawing's coordinates: a selection. */
  overlay?: ReactNode;
}) {
  const ids = useShapeIds();
  const grid = drawing.grid;
  const paper = drawing.background === "grid-paper";
  const unit = unitOf(drawing);
  const shapes = useMemo(() => {
    const all = [...drawing.shapes, ...(extra ? [extra] : [])];
    return asPlayers ? all.filter((s) => s.visibility !== "dm") : all;
  }, [drawing.shapes, extra, asPlayers]);
  // Each door cuts as deep as the wall it's on.
  const cuts = useMemo(() => {
    const walls = shapes.filter((s) => s.type === "room" || s.type === "wall");
    return new Map(shapes.filter((s) => s.type === "opening").map((o) => [o.id, (nearestWall(walls, o.x, o.y, o.width)?.width ?? WALL_WIDTH.thin) * unit + 2 * unit]));
  }, [shapes, unit]);
  const view = (s: MapShape, part?: "floor" | "wall") => (
    <ShapeView key={part ? `${s.id}-${part}` : s.id} shape={s} ids={ids} unit={unit} {...(onPick ? { onPick } : {})} {...(part ? { part } : {})} {...(s.type === "opening" ? { cut: cuts.get(s.id) ?? WALL_WIDTH.thin * unit } : {})} onDark={drawing.background === "stone"} />
  );
  const inLayer = (n: number) => shapes.filter((s) => layerOf(s) === n);
  return (
    <svg
      viewBox={`0 0 ${drawing.width} ${drawing.height}`}
      preserveAspectRatio="none"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn("block h-full w-full", className)}
    >
      <Patterns ids={ids} unit={unit} />
      {drawing.background !== "none" && <rect width={drawing.width} height={drawing.height} fill={paper ? "#f3ede0" : drawing.background === "stone" ? "#2d2d33" : "#efe4cc"} />}
      {paper && <path d={gridPath(drawing.width, drawing.height, "squares", 20)} stroke="rgb(90 120 160 / 0.18)" strokeWidth={1} vectorEffect="non-scaling-stroke" fill="none" />}
      {inLayer(0).map((s) => view(s))}
      {inLayer(1).filter((s) => s.type === "room").map((s) => view(s, "floor"))}
      {inLayer(1).map((s) => (s.type === "room" ? view(s, "wall") : view(s)))}
      {inLayer(3).map((s) => view(s))}
      {inLayer(4).map((s) => view(s))}
      {grid && grid.kind !== "none" && (
        <path
          d={gridPath(drawing.width, drawing.height, grid.kind, grid.size)}
          stroke={drawing.background === "stone" ? "rgb(200 200 220 / 0.14)" : "rgb(90 70 40 / 0.3)"}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          fill="none"
        />
      )}
      {overlay}
    </svg>
  );
}

/** A door, window or opening on a piece of wall: for the tool panel. */
export function OpeningIcon({ kind }: { kind: MapOpening["kind"] }) {
  return (
    <svg viewBox="-16 -16 32 24" aria-hidden className="size-6 shrink-0">
      <path d="M -16 0 H 16" stroke="#ebe8fb" strokeWidth={5} />
      <OpeningView opening={{ id: "icon", type: "opening", kind, x: 0, y: 0, width: 18 }} unit={0.6} cut={6} pick={{}} />
    </svg>
  );
}

/** What a new drawing starts with, by what it's a map of: parchment outdoors; a 5 ft grid inside, on grid paper or stone. */
export function drawingDefaults(kind: NonNullable<MapDrawing["kind"]>): Pick<MapDrawing, "kind" | "background" | "grid"> {
  if (kind === "interior") return { kind, background: "grid-paper", grid: { kind: "squares", size: 50, label: "5 ft" } };
  if (kind === "dungeon") return { kind, background: "stone", grid: { kind: "squares", size: 50, label: "5 ft" } };
  return { kind, background: "parchment", grid: { kind: "none", size: 50 } };
}

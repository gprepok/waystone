import type { MapDrawing, MapShape, MapStamp, MapStroke } from "@waystone/schema";
import { cn } from "@waystone/ui";
import { type PointerEvent, useId } from "react";

/**
 * Drawn maps (PLANNING.md Phase 3b, M5), as SVG: terrain painted with brushes, paths smoothed
 * through the points they were drawn with, buildings, areas and stamps, and a grid on top. Shapes,
 * not pixels: sharp at any zoom, and every stroke can still be changed or rubbed out.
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

/** One drawn shape. With `onPick`, a click on it picks it (the eraser). */
export function ShapeView({ shape, ids, onPick }: { shape: MapShape; ids: Record<string, string>; onPick?: (id: string) => void }) {
  const pick = onPick
    ? {
        onPointerDown: (e: PointerEvent) => {
          e.stopPropagation();
          onPick(shape.id);
        },
        style: { cursor: "pointer" },
        "data-shape": shape.id,
      }
    : { "data-shape": shape.id };
  if (shape.type === "stroke") return <StrokeView stroke={shape} ids={ids} pick={pick} />;
  if (shape.type === "area") return <path d={smoothPath(shape.points, true)} fill="rgb(141 107 255 / 0.14)" stroke="#6b4fd8" strokeWidth={3} strokeDasharray="10 7" {...pick} />;
  if (shape.type === "building") return <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} fill="#c9a97c" stroke="#5a4530" strokeWidth={2.5} {...pick} />;
  return (
    <g transform={`translate(${shape.x} ${shape.y}) scale(${shape.size / 40})`} {...pick}>
      <Stamp stamp={shape.stamp} />
    </g>
  );
}

function StrokeView({ stroke, ids, pick }: { stroke: MapStroke; ids: Record<string, string>; pick: Record<string, unknown> }) {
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

/** The patterns terrain brushes are painted with: trees, hills, reeds. Their ids are unique per drawing. */
function Patterns({ ids }: { ids: Record<string, string> }) {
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
    </defs>
  );
}

export function useShapeIds(): Record<string, string> {
  const base = useId().replace(/[^A-Za-z0-9_-]/g, "");
  return { forest: `${base}-forest`, hills: `${base}-hills`, swamp: `${base}-swamp` };
}

/** A drawn map, filling its box (which has the drawing's shape). */
export function DrawingView({
  drawing,
  className,
  onPick,
  extra,
  title,
}: {
  drawing: MapDrawing;
  className?: string;
  /** Makes each shape clickable (the eraser). */
  onPick?: (id: string) => void;
  /** Drawn on top: the stroke being drawn. */
  extra?: MapShape | null;
  title?: string;
}) {
  const ids = useShapeIds();
  const grid = drawing.grid;
  const paper = drawing.background === "grid-paper";
  return (
    <svg
      viewBox={`0 0 ${drawing.width} ${drawing.height}`}
      preserveAspectRatio="none"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn("block h-full w-full", className)}
    >
      <Patterns ids={ids} />
      {drawing.background !== "none" && <rect width={drawing.width} height={drawing.height} fill={paper ? "#f3ede0" : "#efe4cc"} />}
      {paper && <path d={gridPath(drawing.width, drawing.height, "squares", 20)} stroke="rgb(90 120 160 / 0.18)" strokeWidth={1} vectorEffect="non-scaling-stroke" fill="none" />}
      {drawing.shapes.map((s) => (
        <ShapeView key={s.id} shape={s} ids={ids} {...(onPick ? { onPick } : {})} />
      ))}
      {extra && <ShapeView shape={extra} ids={ids} />}
      {grid && grid.kind !== "none" && <path d={gridPath(drawing.width, drawing.height, grid.kind, grid.size)} stroke="rgb(90 70 40 / 0.3)" strokeWidth={1} vectorEffect="non-scaling-stroke" fill="none" />}
    </svg>
  );
}

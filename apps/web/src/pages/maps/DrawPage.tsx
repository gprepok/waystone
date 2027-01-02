import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import type { MapDrawing, MapLabel, MapOpening, MapRoom, MapShape, MapStamp, MapWall } from "@waystone/schema";
import { Banner, Button, Checkbox, RangeField, Select, TextField } from "@waystone/ui";
import { CircleAlert, Copy, Map as MapIcon, Maximize2, Redo2, RotateCw, Save, Trash2, Undo2 } from "lucide-react";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type StoredWorldMap, itemId, surfaceOf, updateMapItems, useMapSaveFailure, useMaps } from "../../data/maps";
import { saveChanges } from "../../data/save";
import { useCanEdit } from "../../library";
import { CardGridSkeleton, EmptyState, LoadError, PageHeader } from "../common";
import { FullScreen } from "../FullScreen";
import { DUNGEON, DrawingView, FLOORS, FURNITURE, type Floor, STROKE_STYLES, type StrokeStyle, TERRAIN, addPoint } from "./drawing";
import { freelyTurns, moveShape, nearestWall, rotateShape, shapeAt, shapeBounds, snapTo, unitOf } from "./geometry";
import { MapViewer, type Overlay } from "./MapViewer";
import { LabelInspector, LabelMark, type Selected } from "./pins";
import { type Tool, ToolPanel } from "./tools";

const route = getRouteApi("/maps/$mapId/draw");

/**
 * Drawing a map (PLANNING.md Phase 3b, M5; interiors and dungeons, #32): terrain brushes, paths,
 * buildings, areas and stamps; rooms (square, round, octagonal, hexagonal), walls straight, curved
 * or rough, doors and windows that sit in them, furniture and dungeon features; labels in the
 * map's lettering. Select to move, turn, resize, duplicate, hide from players or delete. The
 * eraser, undo, a grid to snap to. On parchment, grid paper or stone, or over the map's picture
 * (to trace it). The drawing is saved as shapes when you choose to save.
 */
export function DrawPage() {
  const { t } = useTranslation();
  const { mapId } = route.useParams();
  const maps = useMaps();
  const canEdit = useCanEdit();
  if (maps.status === "loading") return <CardGridSkeleton count={1} />;
  if (maps.status === "error") return <LoadError error={maps.error} />;
  const map = maps.docs.find((m) => m.data.id === mapId);
  if (!map || !surfaceOf(map.data)) return <EmptyState icon={<MapIcon />} title={t("maps.title")} body={t("maps.notFound")} />;
  if (!canEdit || map.readOnly) return <EmptyState icon={<MapIcon />} title={map.data.name} body={t("maps.draw.readOnly")} />;
  return <Drawer key={map.path} map={map} />;
}

/** Brush sizes for a 2000-pixel-wide drawing; bigger drawings scale them up. */
const SIZES: Record<string, number> = { land: 90, water: 90, forest: 90, hills: 90, swamp: 90, road: 10, river: 16, wall: 12, stamp: 60 };
const HISTORY = 100;
/** How many squares a piece of furniture or a dungeon feature covers (one, unless listed). */
const SQUARES: Partial<Record<MapStamp["stamp"], number>> = {
  table: 2, "round-table": 1.5, bench: 2, bed: 2, bookcase: 2, wardrobe: 1.5, fireplace: 2, rug: 2, counter: 2,
  stairs: 2, "spiral-stairs": 2, fountain: 2, sarcophagus: 2, altar: 2, pit: 1.5, cage: 1.5,
}; // prettier-ignore
/** Placed DM-only: players shouldn't see them until they're found. */
const SECRET = new Set<string>(["stamp:trap", "opening:secret"]);

/** One step to undo: the drawing as it was, or the map's labels as they were (saved as they change, apart from the drawing). */
type Step = { drawing: MapDrawing } | { labels: MapLabel[] };

type Drag =
  | { mode: "move"; from: { x: number; y: number }; shape: MapShape; before: MapDrawing; moved: boolean }
  | { mode: "rotate"; shape: MapShape; before: MapDrawing }
  | { mode: "resize"; corner: [number, number]; shape: MapShape; before: MapDrawing };

function Drawer({ map }: { map: StoredWorldMap }) {
  const { t } = useTranslation();
  const [saveFailure, dismissSaveFailure] = useMapSaveFailure();
  const navigate = useNavigate();
  const m = map.data;
  const full = (route.useSearch() as { full?: string }).full === "1";
  const setFull = (on: boolean) => void navigate({ to: "/maps/$mapId/draw", params: { mapId: m.id }, search: on ? { full: "1" } : {}, replace: true });
  const picture = surfaceOf(m)!;
  // A picture map without a drawing yet: draw over it (to trace it).
  const [saved, setSaved] = useState<MapDrawing>(() => m.drawing ?? { width: picture.width, height: picture.height, background: "none", grid: { kind: "none", size: 50 }, shapes: [] });
  const [draft, setDraft] = useState<MapDrawing>(saved);
  const past = useRef<Step[]>([]);
  const future = useRef<Step[]>([]);
  const interior = draft.kind === "interior" || draft.kind === "dungeon";
  const [tool, setTool] = useState<Tool>(m.drawing?.shapes.length ? "select" : interior ? "room:rect" : "land");
  const factor = draft.width / 2000;
  const [sizes, setSizes] = useState<Record<string, number>>(() => Object.fromEntries(Object.entries(SIZES).map(([k, v]) => [k, Math.round(v * factor)])));
  const [progress, setProgress] = useState<MapShape | null>(null);
  const [floor, setFloor] = useState<Floor>(draft.kind === "dungeon" ? "flagstone" : "wood");
  const [roomWall, setRoomWall] = useState<MapRoom["wall"]>(draft.kind === "dungeon" ? "rock" : "thick");
  const [wallStyle, setWallStyle] = useState<Exclude<MapWall["style"], "cave">>(draft.kind === "dungeon" ? "rock" : "thin");
  const [bend, setBend] = useState(0);
  const [snap, setSnap] = useState(true);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<Drag | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [selected, setSelected] = useState<Selected>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "conflict" | "failed">("idle");
  const [failure, setFailure] = useState("");
  const dirty = draft !== saved;
  const unit = unitOf(draft);
  const grid = draft.grid ?? { kind: "none" as const, size: 50 };
  const square = grid.kind === "squares" ? grid.size : 50 * unit;
  /** What points snap to: the grid's corners (or half of them), when there's a square grid. */
  const step = (part = 1) => (snap && grid.kind === "squares" ? grid.size * part : undefined);
  const pickedShape = draft.shapes.find((s) => s.id === picked);

  const remember = (step: Step) => {
    past.current = [...past.current.slice(-HISTORY + 1), step];
    future.current = [];
  };
  const commit = (next: MapDrawing) => {
    remember({ drawing: draft });
    setDraft(next);
    setStatus("idle");
  };
  /** Change the map's labels (saved straight away), as one step to undo. */
  const changeLabels = (fn: (list: MapLabel[]) => MapLabel[]) => {
    remember({ labels: m.labels ?? [] });
    void updateMapItems(map, "labels", fn);
  };
  /** Go back (or forward) one step, keeping where we are for the other way. */
  const travel = (from: Step[], to: Step[]) => {
    const s = from.pop();
    if (!s) return;
    if ("drawing" in s) {
      to.push({ drawing: draft });
      setDraft(s.drawing);
    } else {
      to.push({ labels: m.labels ?? [] });
      void updateMapItems(map, "labels", () => s.labels);
      if (selected?.kind === "label" && !s.labels.some((l) => l.id === selected.id)) setSelected(null);
    }
  };
  const undo = () => travel(past.current, future.current);
  const redo = () => travel(future.current, past.current);
  const save = async () => {
    setStatus("saving");
    try {
      const result = await saveChanges(map, { drawing: draft });
      if (result.status === "saved") {
        setSaved(draft);
        setStatus("saved");
      } else setStatus("conflict");
    } catch (err) {
      // Refused (too big, say): the drawing stays here, unsaved, with the reason.
      setFailure(err instanceof Error ? err.message : String(err));
      setStatus("failed");
    }
  };
  const replace = (shape: MapShape) => commit({ ...draft, shapes: draft.shapes.map((s) => (s.id === shape.id ? shape : s)) });
  const remove = (id: string) => {
    commit({ ...draft, shapes: draft.shapes.filter((s) => s.id !== id) });
    setPicked(null);
  };
  const duplicate = (s: MapShape) => {
    const copy = { ...moveShape(s, square, square), id: itemId() } as MapShape;
    commit({ ...draft, shapes: [...draft.shapes, copy] });
    setPicked(copy.id);
  };

  /** The wall being drawn, point by point: done with a double click, Enter, Esc or back on its first point. */
  const finishWall = (close = false) => {
    const wall = progress;
    setProgress(null);
    if (!wall || wall.type !== "wall" || wall.style === "cave") return;
    const points = close ? [...wall.points, wall.points[0]!, wall.points[1]!] : wall.points;
    if (points.length < 4) return;
    const bulges = bend ? Array.from({ length: points.length / 2 - 1 }, () => bend) : undefined;
    add({ ...wall, points: points as typeof wall.points, ...(bulges ? { bulges } : {}) });
  };

  // Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z), Ctrl+S and Ctrl+D; R, Delete, Enter and Esc; while the keyboard isn't in a field.
  const removeLabel = (id: string) => {
    changeLabels((list) => list.filter((l) => l.id !== id));
    setSelected(null);
  };
  const keys = useRef({ undo, redo, save, duplicate, remove, replace, finishWall, pickedShape, progress, selected, removeLabel });
  keys.current = { undo, redo, save, duplicate, remove, replace, finishWall, pickedShape, progress, selected, removeLabel };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable || el.closest?.('[role="dialog"]')) return;
      const k = keys.current;
      const key = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (key === "z" && !e.shiftKey) k.undo();
        else if (key === "y" || (key === "z" && e.shiftKey)) k.redo();
        else if (key === "s") void k.save();
        else if (key === "d" && k.pickedShape) k.duplicate(k.pickedShape);
        else return;
      } else if (key === "enter" || key === "escape") {
        if (k.progress?.type === "wall") k.finishWall();
        else if (key === "escape") (setPicked(null), setSelected(null));
        else return;
      } else if (k.pickedShape && (key === "delete" || key === "backspace")) k.remove(k.pickedShape.id);
      else if (k.selected?.kind === "label" && (key === "delete" || key === "backspace")) k.removeLabel(k.selected.id);
      else if (k.pickedShape && key === "r") k.replace(rotateShape(k.pickedShape, 90));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const sizeKey = tool.startsWith("stamp:") ? "stamp" : tool;
  const size = sizes[sizeKey];
  const add = (shape: MapShape) => commit({ ...draft, shapes: [...draft.shapes, SECRET.has(tool) ? { ...shape, visibility: "dm" } : shape] });
  const chooseTool = (next: Tool) => {
    if (progress?.type === "wall") finishWall();
    setTool(next);
    if (next !== "select") setPicked(null);
    if (next !== "select" && next !== "text") setSelected(null);
  };

  /** A door or window where the pointer is: on the nearest wall, along it, or where it is. */
  const openingAt = (kind: MapOpening["kind"], p: { x: number; y: number }): MapOpening => {
    const on = nearestWall(draft.shapes, p.x, p.y, square * 0.75);
    const width = kind === "double" ? square * 2 : kind === "slit" ? square * 0.6 : square;
    return { id: itemId(), type: "opening", kind, x: Math.round((on?.x ?? p.x) * 10) / 10, y: Math.round((on?.y ?? p.y) * 10) / 10, width, ...(on?.angle ? { rotation: on.angle } : {}) };
  };

  const layer = (o: Overlay) => {
    const at = (e: PointerEvent) => {
      const p = o.toMap(e.clientX, e.clientY);
      return { x: Math.round(p.x * draft.width * 10) / 10, y: Math.round(p.y * draft.height * 10) / 10 };
    };
    const snapped = (p: { x: number; y: number }, part = 1) => ({ x: snapTo(p.x, step(part)), y: snapTo(p.y, step(part)) });
    const handle = 7 / o.scale;
    const box = pickedShape ? shapeBounds(pickedShape, unit) : null;
    const corners: [number, number][] = box ? [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]] : [];
    const turnAt: [number, number] | null = box && pickedShape && freelyTurns(pickedShape) ? [(box[0] + box[2]) / 2, box[1] - 22 / o.scale] : null;
    const resizes = pickedShape && pickedShape.type !== "wall" && pickedShape.type !== "stroke" && pickedShape.type !== "area";

    const down = (e: PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const p = at(e);
      start.current = p;
      if (tool === "select") {
        if (pickedShape && turnAt && Math.hypot(p.x - turnAt[0], p.y - turnAt[1]) <= handle * 1.6) {
          drag.current = { mode: "rotate", shape: pickedShape, before: draft };
          return;
        }
        const corner = resizes ? corners.findIndex(([x, y]) => Math.hypot(p.x - x, p.y - y) <= handle * 1.6) : -1;
        if (pickedShape && corner >= 0) {
          drag.current = { mode: "resize", corner: corners[(corner + 2) % 4]!, shape: pickedShape, before: draft };
          return;
        }
        const hit = box && p.x >= box[0] && p.x <= box[2] && p.y >= box[1] && p.y <= box[3] ? pickedShape : shapeAt(draft.shapes, p.x, p.y, unit, 4 / o.scale);
        setPicked(hit?.id ?? null);
        setSelected(null);
        if (hit) drag.current = { mode: "move", from: p, shape: hit, before: draft, moved: false };
        return;
      }
      if (tool in STROKE_STYLES) setProgress({ id: itemId(), type: "stroke", style: tool as StrokeStyle, width: size ?? 10, points: [p.x, p.y] });
      else if (tool === "area") setProgress({ id: itemId(), type: "area", points: [p.x, p.y] });
      else if (tool === "building") setProgress({ id: itemId(), type: "building", x: p.x, y: p.y, w: 1, h: 1 });
      else if (tool === "cave-wall") setProgress({ id: itemId(), type: "wall", style: "cave", points: [p.x, p.y] });
      else if (tool.startsWith("room:")) {
        const s = snapped(p, tool === "room:rect" ? 1 : 0.5);
        start.current = s;
        setProgress({ id: itemId(), type: "room", form: tool.slice(5) as MapRoom["form"], x: s.x, y: s.y, w: 1, h: 1, floor, wall: roomWall });
      } else if (tool === "straight-wall") {
        const s = snapped(p);
        const wall = progress?.type === "wall" ? progress : null;
        if (!wall) {
          setProgress({ id: itemId(), type: "wall", style: wallStyle, points: [s.x, s.y] });
          return;
        }
        const n = wall.points.length;
        // Back on the last point (a double click), or on the first: done.
        if (Math.hypot(s.x - wall.points[n - 2]!, s.y - wall.points[n - 1]!) < handle) return finishWall();
        if (n >= 4 && Math.hypot(s.x - wall.points[0]!, s.y - wall.points[1]!) < handle * 1.5) return finishWall(true);
        setProgress({ ...wall, points: [...wall.points, s.x, s.y] as typeof wall.points });
      } else if (tool.startsWith("opening:")) add(openingAt(tool.slice(8) as MapOpening["kind"], p));
      else if (tool.startsWith("stamp:")) {
        const stamp = tool.slice(6) as MapStamp["stamp"];
        const inside = FURNITURE.includes(stamp) || DUNGEON.includes(stamp);
        const s = inside ? snapped(p, 0.5) : p;
        add({ id: itemId(), type: "stamp", stamp, x: s.x, y: s.y, size: inside ? Math.round(square * (SQUARES[stamp] ?? 1)) : (size ?? 60) });
      } else if (tool === "text") {
        const id = itemId();
        changeLabels((list) => [...list, { id, x: p.x / draft.width, y: p.y / draft.height, text: t("maps.labels.new"), visibility: "players" }]);
        setSelected({ kind: "label", id });
      }
    };
    const move = (e: PointerEvent<HTMLDivElement>) => {
      const p = at(e);
      if (tool === "straight-wall" || tool.startsWith("opening:")) setHover(p);
      const d = drag.current;
      if (d) {
        let next: MapShape = d.shape;
        if (d.mode === "move") {
          const part = d.shape.type === "stamp" ? 0.5 : 1;
          let dx = p.x - d.from.x;
          let dy = p.y - d.from.y;
          if (!d.moved && Math.hypot(dx, dy) < 3 / o.scale) return;
          d.moved = true;
          if (d.shape.type === "opening") {
            // A door slides along its wall, or onto another.
            const o2 = openingAt(d.shape.kind, { x: d.shape.x + dx, y: d.shape.y + dy });
            next = { ...d.shape, x: o2.x, y: o2.y, ...(o2.rotation !== undefined ? { rotation: o2.rotation } : {}) };
          } else {
            dx = snapTo(dx, step(part));
            dy = snapTo(dy, step(part));
            next = moveShape(d.shape, dx, dy);
          }
        } else if (d.mode === "rotate") {
          const b = shapeBounds(d.shape, unit);
          const c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
          let angle = (Math.atan2(p.y - c[1]!, p.x - c[0]!) * 180) / Math.PI + 90;
          if (snap) angle = Math.round(angle / 15) * 15;
          if (angle > 180) angle -= 360;
          next = freelyTurns(d.shape) ? { ...d.shape, rotation: Math.round(angle * 10) / 10 } : d.shape;
        } else {
          const s = d.shape;
          const [fx, fy] = d.corner;
          if (s.type === "room" || s.type === "building") {
            const q = snapped(p);
            next = { ...s, x: Math.min(fx, q.x), y: Math.min(fy, q.y), w: Math.max(square / 2, Math.abs(q.x - fx)), h: Math.max(square / 2, Math.abs(q.y - fy)) };
          } else if (s.type === "stamp") {
            next = { ...s, size: Math.min(2000, Math.max(4, Math.round(2 * Math.max(Math.abs(p.x - s.x), Math.abs(p.y - s.y)) / (s.rotation && s.rotation % 90 ? Math.SQRT2 : 1)))) };
          } else if (s.type === "opening") {
            const a = ((s.rotation ?? 0) * Math.PI) / 180;
            const along = Math.abs((p.x - s.x) * Math.cos(a) + (p.y - s.y) * Math.sin(a));
            next = { ...s, width: Math.min(2000, Math.max(square / 4, snapTo(2 * along, step(0.5)))) };
          }
        }
        setDraft({ ...draft, shapes: draft.shapes.map((x) => (x.id === next.id ? next : x)) });
        return;
      }
      if (!progress || !start.current) return;
      if (progress.type === "stroke" || progress.type === "area" || (progress.type === "wall" && progress.style === "cave")) setProgress({ ...progress, points: addPoint(progress.points, p.x, p.y, 3 / o.scale) });
      else if (progress.type === "building") {
        const s = start.current;
        setProgress({ ...progress, x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.max(1, Math.abs(p.x - s.x)), h: Math.max(1, Math.abs(p.y - s.y)) });
      } else if (progress.type === "room") {
        const s = start.current;
        if (progress.form === "rect") {
          const q = snapped(p);
          setProgress({ ...progress, x: Math.min(s.x, q.x), y: Math.min(s.y, q.y), w: Math.max(1, Math.abs(q.x - s.x)), h: Math.max(1, Math.abs(q.y - s.y)) });
        } else {
          // From the centre out; Shift for an oval.
          const rx = Math.max(1, snapTo(e.shiftKey ? Math.abs(p.x - s.x) : Math.hypot(p.x - s.x, p.y - s.y), step(0.5)));
          const ry = e.shiftKey ? Math.max(1, snapTo(Math.abs(p.y - s.y), step(0.5))) : rx;
          setProgress({ ...progress, x: s.x - rx, y: s.y - ry, w: rx * 2, h: ry * 2 });
        }
      }
    };
    const up = () => {
      const d = drag.current;
      drag.current = null;
      if (d) {
        // One step to undo, for the whole drag.
        if (draft !== d.before) {
          remember({ drawing: d.before });
          setStatus("idle");
        }
        return;
      }
      if (tool === "straight-wall") return; // point by point
      const shape = progress;
      setProgress(null);
      start.current = null;
      if (!shape) return;
      if ((shape.type === "area" && shape.points.length < 6) || (shape.type === "wall" && shape.points.length < 4)) return;
      if ((shape.type === "building" || shape.type === "room") && (shape.w < 2 || shape.h < 2)) return;
      add(shape);
    };

    // What's being drawn, and the selection.
    const wallPreview: MapShape | null =
      progress?.type === "wall" && progress.style !== "cave" && hover
        ? (() => {
            const s = snapped(hover);
            const points = [...progress.points, s.x, s.y];
            return { ...progress, points: points as typeof progress.points, ...(bend ? { bulges: Array.from({ length: points.length / 2 - 1 }, () => bend) } : {}) };
          })()
        : progress?.type === "wall" && progress.style !== "cave" && bend
          ? { ...progress, bulges: Array.from({ length: Math.max(0, progress.points.length / 2 - 1) }, () => bend) }
          : null;
    const ghost = tool.startsWith("opening:") && hover ? { ...openingAt(tool.slice(8) as MapOpening["kind"], hover), visibility: "dm" as const } : null;
    const overlay = box ? (
      <g pointerEvents="none">
        <rect x={box[0]} y={box[1]} width={box[2] - box[0]} height={box[3] - box[1]} fill="none" stroke="#7957ee" strokeWidth={2 / o.scale} strokeDasharray={`${6 / o.scale} ${4 / o.scale}`} />
        {resizes && corners.map(([x, y], i) => <rect key={i} x={x - handle / 2} y={y - handle / 2} width={handle} height={handle} fill="#fff" stroke="#7957ee" strokeWidth={2 / o.scale} data-handle="resize" />)}
        {turnAt && (
          <>
            <line x1={turnAt[0]} y1={turnAt[1]} x2={turnAt[0]} y2={box[1]} stroke="#7957ee" strokeWidth={2 / o.scale} />
            <circle cx={turnAt[0]} cy={turnAt[1]} r={handle * 0.8} fill="#fff" stroke="#7957ee" strokeWidth={2.5 / o.scale} data-handle="rotate" />
          </>
        )}
      </g>
    ) : null;
    return (
      <>
        <div className="absolute inset-0" style={{ pointerEvents: tool === "erase" ? "auto" : "none" }}>
          <DrawingView
            drawing={draft}
            extra={wallPreview ?? ghost ?? progress}
            overlay={tool === "select" ? overlay : null}
            {...(tool === "erase" ? { onPick: (id: string) => commit({ ...draft, shapes: draft.shapes.filter((s) => s.id !== id) }) } : {})}
          />
        </div>
        {tool !== "move" && tool !== "erase" && (
          <div
            data-map-item
            data-testid="draw-layer"
            className="absolute inset-0"
            style={{ cursor: tool === "select" ? "default" : "crosshair", touchAction: "none" }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onPointerLeave={() => setHover(null)}
            onDoubleClick={() => tool === "straight-wall" && finishWall()}
          />
        )}
        {(m.labels ?? []).map((l) => (
          <LabelMark
            key={l.id}
            label={l}
            overlay={o}
            pictureWidth={picture.width}
            editing={tool === "text" || tool === "select"}
            selected={selected?.kind === "label" && selected.id === l.id}
            onSelect={() => (setSelected({ kind: "label", id: l.id }), setPicked(null))}
            onMove={(to) => changeLabels((list) => list.map((x) => (x.id === l.id ? { ...x, ...to } : x)))}
          />
        ))}
      </>
    );
  };

  const hint = tool.startsWith("stamp:")
    ? FURNITURE.includes(tool.slice(6) as MapStamp["stamp"]) || DUNGEON.includes(tool.slice(6) as MapStamp["stamp"])
      ? "furniture"
      : "stamp"
    : tool.startsWith("room:")
      ? tool === "room:rect"
        ? "room"
        : "roundRoom"
      : tool.startsWith("opening:")
        ? "opening"
        : tool in STROKE_STYLES
          ? TERRAIN.includes(tool as StrokeStyle)
            ? "terrain"
            : "path"
          : tool === "cave-wall"
            ? "caveWall"
            : tool === "straight-wall"
              ? "straightWall"
              : (tool as "select" | "move" | "building" | "area" | "text" | "erase");
  const selectedLabel = selected?.kind === "label" ? (m.labels ?? []).find((l) => l.id === selected.id) : undefined;
  const roomShown = pickedShape?.type === "room" ? pickedShape : tool.startsWith("room:") ? ({ floor, wall: roomWall } as Pick<MapRoom, "floor" | "wall">) : null;
  const setRoom = (change: Partial<Pick<MapRoom, "floor" | "wall">>) => {
    if (pickedShape?.type === "room") replace({ ...pickedShape, ...change });
    if (change.floor) setFloor(change.floor);
    if (change.wall) setRoomWall(change.wall);
  };

  const actions = (
    <>
      <span role="status" className="text-sm text-muted">
        {status === "saving" ? t("common.saving") : status === "conflict" ? t("maps.draw.conflict") : status === "failed" ? t("maps.draw.failed", { message: failure }) : dirty ? t("maps.draw.unsaved") : status === "saved" ? t("maps.draw.saved") : ""}
      </span>
      <Button variant="ghost" aria-label={t("maps.draw.undo")} disabled={!past.current.length} onClick={undo}>
        <Undo2 />
      </Button>
      <Button variant="ghost" aria-label={t("maps.draw.redo")} disabled={!future.current.length} onClick={redo}>
        <Redo2 />
      </Button>
      <Button variant="primary" disabled={!dirty || status === "saving"} onClick={() => void save()}>
        <Save />
        {t("common.save")}
      </Button>
    </>
  );
  const body = (
    <>
      {saveFailure && (
        <Banner tone="danger" icon={<CircleAlert />} title={t("maps.saveFailed", { message: saveFailure })} action={<Button size="sm" variant="ghost" onClick={dismissSaveFailure}>{t("common.dismiss")}</Button>} />
      )}
      <div className="flex flex-wrap items-start gap-4">
        <ToolPanel tool={tool} onTool={chooseTool} kind={draft.kind} />

        <div className="grid min-w-0 flex-[999_1_36rem] gap-2">
          <div className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface px-3 py-2">
            {size !== undefined && hint !== "furniture" && (
              <RangeField className="w-64" label={t("maps.draw.size")} unit={t("maps.units.px")} min={2} max={Math.round(400 * factor)} value={size} onChange={(value) => setSizes((x) => ({ ...x, [sizeKey]: value }))} />
            )}
            {roomShown && (
              <>
                <Select className="w-36" label={t("maps.draw.floor")} value={roomShown.floor} onChange={(e) => setRoom({ floor: e.target.value as Floor })} options={(Object.keys(FLOORS) as Floor[]).map((f) => ({ value: f, label: t(`maps.draw.floors.${f}`) }))} />
                <Select className="w-36" label={t("maps.draw.walls")} value={roomShown.wall} onChange={(e) => setRoom({ wall: e.target.value as MapRoom["wall"] })} options={(["thin", "thick", "rock", "none"] as const).map((w) => ({ value: w, label: t(`maps.draw.wallStyles.${w}`) }))} />
              </>
            )}
            {tool === "straight-wall" && (
              <>
                <Select className="w-36" label={t("maps.draw.walls")} value={wallStyle} onChange={(e) => setWallStyle(e.target.value as typeof wallStyle)} options={(["thin", "thick", "rock"] as const).map((w) => ({ value: w, label: t(`maps.draw.wallStyles.${w}`) }))} />
                <RangeField className="w-48" label={t("maps.draw.bend")} unit="%" min={-100} max={100} value={Math.round(bend * 100)} onChange={(v) => setBend(v / 100)} />
              </>
            )}
            <Select
              className="w-32"
              label={t("maps.draw.grid")}
              value={grid.kind}
              onChange={(e) => commit({ ...draft, grid: { ...grid, kind: e.target.value as typeof grid.kind } })}
              options={(["none", "squares", "hexes"] as const).map((k) => ({ value: k, label: t(`maps.draw.grids.${k}`) }))}
            />
            {grid.kind !== "none" && (
              <>
                <TextField className="w-24" label={t("maps.draw.gridSize")} type="number" min={8} max={1000} value={String(grid.size)} onChange={(e) => Number(e.target.value) >= 8 && commit({ ...draft, grid: { ...grid, size: Number(e.target.value) } })} />
                <TextField className="w-24" label={t("maps.draw.gridLabel")} placeholder="5 ft" value={grid.label ?? ""} maxLength={20} onChange={(e) => commit({ ...draft, grid: { ...grid, ...(e.target.value ? { label: e.target.value } : {}) } })} />
              </>
            )}
            {grid.kind === "squares" && <Checkbox className="pb-2" label={t("maps.draw.snap")} checked={snap} onChange={(e) => setSnap(e.target.checked)} />}
            <Select
              className="w-40"
              label={t("maps.draw.background")}
              value={draft.background}
              onChange={(e) => commit({ ...draft, background: e.target.value as MapDrawing["background"] })}
              options={[
                { value: "parchment", label: t("maps.parchment") },
                { value: "grid-paper", label: t("maps.gridPaper") },
                { value: "stone", label: t("maps.stone") },
                ...(m.picture ? [{ value: "none", label: t("maps.draw.overPicture") }] : []),
              ]}
            />
            <span className="ml-auto text-sm text-muted">{t(`maps.draw.hints.${hint}`)}</span>
          </div>
          {pickedShape && tool === "select" && (
            <div role="toolbar" aria-label={t("maps.draw.selection")} className="flex flex-wrap items-center gap-2 rounded-lg border border-arcane/50 bg-surface px-3 py-1.5 text-sm">
              <span className="text-muted">{t(`maps.draw.kinds.${pickedShape.type}`)}</span>
              {pickedShape.type !== "stroke" && pickedShape.type !== "area" && pickedShape.type !== "wall" && (
                <Button size="sm" variant="ghost" onClick={() => replace(rotateShape(pickedShape, 90))}>
                  <RotateCw />
                  {t("maps.draw.rotate")}
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => duplicate(pickedShape)}>
                <Copy />
                {t("maps.draw.duplicate")}
              </Button>
              <Checkbox
                label={t("maps.draw.dmOnly")}
                checked={pickedShape.visibility === "dm"}
                onChange={(e) => {
                  const { visibility: _, ...rest } = pickedShape;
                  replace((e.target.checked ? { ...rest, visibility: "dm" } : rest) as MapShape);
                }}
              />
              <Button size="sm" variant="ghost" className="text-danger" onClick={() => remove(pickedShape.id)}>
                <Trash2 />
                {t("common.delete")}
              </Button>
            </div>
          )}
          <MapViewer picture={{ ...picture, ...(m.picture ? { asset: m.picture.asset } : {}) }} label={t("maps.draw.canvas", { name: m.name })} maxScale={8} overlay={layer} {...(full ? { className: "h-[calc(100dvh-13rem)] min-h-[24rem]" } : {})} />
          <p className="text-xs text-faint">{t("maps.draw.keys")}</p>
        </div>

        {selectedLabel && (
          <aside aria-label={t("maps.labels.editing")} className="grid min-w-0 flex-[1_1_16rem] rounded-xl border border-line bg-surface p-4 md:max-w-[20rem]">
            <LabelInspector key={selectedLabel.id} map={map} label={selectedLabel} onDone={() => setSelected(null)} onChange={changeLabels} />
          </aside>
        )}
      </div>
    </>
  );
  if (full) {
    return (
      <FullScreen title={t("maps.draw.title", { name: m.name })} onExit={() => setFull(false)} actions={actions}>
        {body}
      </FullScreen>
    );
  }
  return (
    <section className="grid gap-4">
      <PageHeader
        title={t("maps.draw.title", { name: m.name })}
        back={
          <Link to="/maps/$mapId" params={{ mapId: m.id }} className="w-fit text-sm text-muted hover:text-arcane-ink">
            {m.name}
          </Link>
        }
        actions={
          <>
            <Button variant="ghost" onClick={() => setFull(true)}>
              <Maximize2 />
              {t("play.fullScreen.enter")}
            </Button>
            {actions}
          </>
        }
      />
      {body}
    </section>
  );
}

import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import type { MapDrawing, MapShape, MapStamp } from "@waystone/schema";
import { Banner, Button, RangeField, Select, TextField, cn } from "@waystone/ui";
import { Brush, CircleAlert, Eraser, Hand, Map as MapIcon, Maximize2, Redo2, Save, Type, Undo2 } from "lucide-react";
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type StoredWorldMap, itemId, surfaceOf, updateMapItems, useMapSaveFailure, useMaps } from "../../data/maps";
import { saveChanges } from "../../data/save";
import { useCanEdit } from "../../library";
import { CardGridSkeleton, EmptyState, LoadError, PageHeader } from "../common";
import { FullScreen } from "../FullScreen";
import { DrawingView, PATHS, STAMPS, STROKE_STYLES, type StrokeStyle, TERRAIN, addPoint } from "./drawing";
import { MapViewer, type Overlay } from "./MapViewer";
import { LabelInspector, LabelMark, type Selected } from "./pins";

const route = getRouteApi("/maps/$mapId/draw");

/**
 * Drawing a map (PLANNING.md Phase 3b, M5): terrain brushes, paths, buildings, areas and stamps,
 * labels in the map's lettering, the eraser, undo, a grid. On its own parchment or grid paper, or
 * over the map's picture (to trace it). The drawing is saved as shapes when you choose to save.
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

type Tool = "move" | StrokeStyle | "area" | "building" | `stamp:${MapStamp["stamp"]}` | "text" | "erase";

/** Brush sizes for a 2000-pixel-wide drawing; bigger drawings scale them up. */
const SIZES: Record<string, number> = { land: 90, water: 90, forest: 90, hills: 90, swamp: 90, road: 10, river: 16, wall: 12, stamp: 60 };
const HISTORY = 100;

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
  const past = useRef<MapDrawing[]>([]);
  const future = useRef<MapDrawing[]>([]);
  const [tool, setTool] = useState<Tool>(m.drawing?.shapes.length ? "move" : "land");
  const factor = draft.width / 2000;
  const [sizes, setSizes] = useState<Record<string, number>>(() => Object.fromEntries(Object.entries(SIZES).map(([k, v]) => [k, Math.round(v * factor)])));
  const [progress, setProgress] = useState<MapShape | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [selected, setSelected] = useState<Selected>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "conflict" | "failed">("idle");
  const [failure, setFailure] = useState("");
  const dirty = draft !== saved;

  const commit = (next: MapDrawing) => {
    past.current = [...past.current.slice(-HISTORY + 1), draft];
    future.current = [];
    setDraft(next);
    setStatus("idle");
  };
  const undo = () => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(draft);
    setDraft(prev);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(draft);
    setDraft(next);
  };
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

  // Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z), and Ctrl+S, while the keyboard isn't in a field.
  const keys = useRef({ undo, redo, save });
  keys.current = { undo, redo, save };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (!(e.ctrlKey || e.metaKey) || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) keys.current.undo();
      else if (key === "y" || (key === "z" && e.shiftKey)) keys.current.redo();
      else if (key === "s") void keys.current.save();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const sizeKey = tool.startsWith("stamp:") ? "stamp" : tool;
  const size = sizes[sizeKey];
  const add = (shape: MapShape) => commit({ ...draft, shapes: [...draft.shapes, shape] });

  const layer = (o: Overlay) => {
    const at = (e: PointerEvent) => {
      const p = o.toMap(e.clientX, e.clientY);
      return { x: Math.round(p.x * draft.width * 10) / 10, y: Math.round(p.y * draft.height * 10) / 10 };
    };
    const down = (e: PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const p = at(e);
      start.current = p;
      if (tool in STROKE_STYLES) setProgress({ id: itemId(), type: "stroke", style: tool as StrokeStyle, width: size ?? 10, points: [p.x, p.y] });
      else if (tool === "area") setProgress({ id: itemId(), type: "area", points: [p.x, p.y] });
      else if (tool === "building") setProgress({ id: itemId(), type: "building", x: p.x, y: p.y, w: 1, h: 1 });
      else if (tool.startsWith("stamp:")) add({ id: itemId(), type: "stamp", stamp: tool.slice(6) as MapStamp["stamp"], x: p.x, y: p.y, size: size ?? 60 });
      else if (tool === "text") {
        const id = itemId();
        void updateMapItems(map, "labels", (list) => [...list, { id, x: p.x / draft.width, y: p.y / draft.height, text: t("maps.labels.new"), visibility: "players" }]);
        setSelected({ kind: "label", id });
      }
    };
    const move = (e: PointerEvent<HTMLDivElement>) => {
      if (!progress || !start.current) return;
      const p = at(e);
      if (progress.type === "stroke" || progress.type === "area") setProgress({ ...progress, points: addPoint(progress.points, p.x, p.y, 3 / o.scale) });
      else if (progress.type === "building") {
        const s = start.current;
        setProgress({ ...progress, x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.max(1, Math.abs(p.x - s.x)), h: Math.max(1, Math.abs(p.y - s.y)) });
      }
    };
    const up = () => {
      const shape = progress;
      setProgress(null);
      start.current = null;
      if (!shape) return;
      if (shape.type === "area" && shape.points.length < 6) return;
      if (shape.type === "building" && (shape.w < 2 || shape.h < 2)) return;
      add(shape);
    };
    return (
      <>
        <div className="absolute inset-0" style={{ pointerEvents: tool === "erase" ? "auto" : "none" }}>
          <DrawingView
            drawing={draft}
            extra={progress}
            {...(tool === "erase" ? { onPick: (id: string) => commit({ ...draft, shapes: draft.shapes.filter((s) => s.id !== id) }) } : {})}
          />
        </div>
        {(m.labels ?? []).map((l) => (
          <LabelMark key={l.id} label={l} overlay={o} pictureWidth={picture.width} editing={tool === "text"} selected={selected?.kind === "label" && selected.id === l.id} onSelect={() => setSelected({ kind: "label", id: l.id })} onMove={(to) => void updateMapItems(map, "labels", (list) => list.map((x) => (x.id === l.id ? { ...x, ...to } : x)))} />
        ))}
        {tool !== "move" && tool !== "erase" && (
          <div data-map-item data-testid="draw-layer" className="absolute inset-0" style={{ cursor: "crosshair", touchAction: "none" }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        )}
      </>
    );
  };

  const toolButton = (id: Tool, label: string, swatch: ReactNode) => (
    <button
      key={id}
      type="button"
      aria-pressed={tool === id}
      onClick={() => setTool(id)}
      className={cn("flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-sm [&_svg]:size-4", tool === id ? "border-arcane bg-arcane/20 text-ink" : "border-line text-muted hover:text-ink")}
    >
      {swatch}
      {label}
    </button>
  );
  const swatch = (color: string, round = false) => <span aria-hidden className={cn("inline-block size-3.5 border border-white/30", round ? "rounded-full" : "rounded-sm")} style={{ background: color }} />;
  const hint: "move" | "terrain" | "path" | "building" | "area" | "stamp" | "text" | "erase" = tool.startsWith("stamp:")
    ? "stamp"
    : tool in STROKE_STYLES
      ? TERRAIN.includes(tool as StrokeStyle)
        ? "terrain"
        : "path"
      : (tool as "move" | "building" | "area" | "text" | "erase");
  const selectedLabel = selected?.kind === "label" ? (m.labels ?? []).find((l) => l.id === selected.id) : undefined;
  const grid = draft.grid ?? { kind: "none" as const, size: 50 };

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
        <aside aria-label={t("maps.draw.tools")} className="grid min-w-0 flex-[0_1_15rem] gap-3">
          <div className="flex flex-wrap gap-1.5">
            {toolButton("move", t("maps.draw.move"), <Hand />)}
            {toolButton("erase", t("maps.draw.erase"), <Eraser />)}
            {toolButton("text", t("maps.draw.text"), <Type />)}
          </div>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("maps.draw.terrain")}</legend>
            <div className="flex flex-wrap gap-1.5">{TERRAIN.map((s) => toolButton(s, t(`maps.draw.styles.${s}`), swatch(STROKE_STYLES[s].color)))}</div>
          </fieldset>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("maps.draw.paths")}</legend>
            <div className="flex flex-wrap gap-1.5">{PATHS.map((s) => toolButton(s, t(`maps.draw.styles.${s}`), swatch(STROKE_STYLES[s].color)))}</div>
          </fieldset>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("maps.draw.shapes")}</legend>
            <div className="flex flex-wrap gap-1.5">
              {toolButton("building", t("maps.draw.building"), swatch("#c9a97c"))}
              {toolButton("area", t("maps.draw.area"), swatch("rgb(141 107 255 / 0.4)"))}
              {STAMPS.map((s) => toolButton(`stamp:${s}`, t(`maps.draw.stamps.${s}`), <Brush />))}
            </div>
          </fieldset>
        </aside>

        <div className="grid min-w-0 flex-[999_1_36rem] gap-2">
          <div className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface px-3 py-2">
            {size !== undefined && (
              <RangeField
                className="w-64"
                label={t("maps.draw.size")}
                unit={t("maps.units.px")}
                min={2}
                max={Math.round(400 * factor)}
                value={size}
                onChange={(value) => setSizes((x) => ({ ...x, [sizeKey]: value }))}
              />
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
            <Select
              className="w-40"
              label={t("maps.draw.background")}
              value={draft.background}
              onChange={(e) => commit({ ...draft, background: e.target.value as MapDrawing["background"] })}
              options={[
                { value: "parchment", label: t("maps.parchment") },
                { value: "grid-paper", label: t("maps.gridPaper") },
                ...(m.picture ? [{ value: "none", label: t("maps.draw.overPicture") }] : []),
              ]}
            />
            <span className="ml-auto text-sm text-muted">{t(`maps.draw.hints.${hint}`)}</span>
          </div>
          <MapViewer picture={{ ...picture, ...(m.picture ? { asset: m.picture.asset } : {}) }} label={t("maps.draw.canvas", { name: m.name })} maxScale={8} overlay={layer} {...(full ? { className: "h-[calc(100dvh-13rem)] min-h-[24rem]" } : {})} />
          <p className="text-xs text-faint">{t("maps.draw.keys")}</p>
        </div>

        {selectedLabel && (
          <aside aria-label={t("maps.labels.editing")} className="grid min-w-0 flex-[1_1_16rem] rounded-xl border border-line bg-surface p-4 md:max-w-[20rem]">
            <LabelInspector key={selectedLabel.id} map={map} label={selectedLabel} onDone={() => setSelected(null)} />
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

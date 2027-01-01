import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import type { MapPlacement, MapRegion } from "@waystone/schema";
import { Banner, Button, Checkbox, RangeField, cn } from "@waystone/ui";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CircleAlert, Hexagon, Layers, MapPin, MousePointer2, Ruler, Type, ZoomIn } from "lucide-react";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type StoredWorldMap, itemId, surfaceOf, updateMapItems, useMapSaveFailure, useMaps } from "../../data/maps";
import { saveChanges } from "../../data/save";
import { type Level, childGroups, deepestScale, groupRect, levelsAt } from "./atlas";
import { DrawingView } from "./drawing";
import { MapViewer, type Overlay, type View } from "./MapViewer";
import { useIsPlayerView } from "../../library";
import { scaleFromGrid } from "./measure";
import { SubMapDialog } from "./SubMapDialog";
import { type Frame, frameOfView } from "./submap";
import { AreaDraftPanel, AreaInspector, AreaOver, AreasList, LineOver, MeasurePanel, ScalePanel, centreOf } from "./measuring";
import { PlacedMaps, PlacementEditor } from "./nested";
import { LabelInspector, LabelMark, OnThisMap, PinInspector, PinMarker, type Selected, pinLabel, usePinTargets } from "./pins";

const route = getRouteApi("/maps/$mapId");

type Tool = "select" | "pin" | "label" | "area" | "scale" | "place";

interface Placing {
  childId: string;
  placement: MapPlacement;
  opacity: number;
}

/**
 * A map's page below its header (PLANNING.md Phase 3b, M3–M4): the map with its pins and labels,
 * and the maps placed on it, which fade in as you zoom in (the atlas); editing pins, labels and
 * where maps are placed. The view is kept in the address (`?at=x,y,zoom`), so any spot can be linked.
 */
export function MapWorkspace({ map, editable, tall = false }: { map: StoredWorldMap; editable: boolean; /** Fill the window (full screen). */ tall?: boolean }) {
  const { t } = useTranslation();
  const [saveFailure, dismissSaveFailure] = useMapSaveFailure();
  const navigate = useNavigate();
  const search = route.useSearch() as { pin?: string; area?: string; at?: string };
  const m = map.data;
  const picture = surfaceOf(m)!;
  const maps = useMaps(m.worldId);
  const all = maps.status === "ready" ? maps.docs : [map];
  const targets = usePinTargets(m.worldId);
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<Tool>("select");
  const [selected, setSelected] = useState<Selected>(search.pin ? { kind: "pin", id: search.pin } : search.area ? { kind: "area", id: search.area } : null);
  const [floors, setFloors] = useState<Record<string, string>>({});
  const [asPlayers, setAsPlayers] = useState(false);
  const playerView = useIsPlayerView();
  const [placing, setPlacing] = useState<Placing | null>(null);
  // A map of what the view shows: its frame, while the dialog is open.
  const [viewSubmap, setViewSubmap] = useState<Frame | null>(null);
  const [focus, setFocus] = useState<{ x: number; y: number; key: string; width?: number } | undefined>(() => {
    const pin = (m.pins ?? []).find((p) => p.id === search.pin);
    if (pin) return { x: pin.x, y: pin.y, key: pin.id };
    const area = (m.areas ?? []).find((a) => a.id === search.area);
    return area ? { ...centreOf(area.points), key: area.id } : undefined;
  });
  // Where the view started, from the address (a linked spot), unless it opens at a pin.
  const [initial] = useState(() => {
    const [x, y, zoom] = (search.at ?? "").split(",").map(Number);
    return !search.pin && !search.area && Number.isFinite(x) && Number.isFinite(y) && zoom ? { x: x!, y: y!, zoom } : undefined;
  });
  const last = useRef<{ view: View; viewport: { width: number; height: number }; at: { x: number; y: number; zoom: number } } | null>(null);
  const [levelKey, setLevelKey] = useState("");

  const levels: Level[] = useMemo(() => {
    void levelKey;
    return last.current ? levelsAt(all, map, last.current.view, last.current.viewport, floors) : [{ map, scale: 1, toRoot: (p) => p }];
  }, [all, map, floors, levelKey]);
  const current = levels[levels.length - 1]!;
  const currentGroup = current.group;
  const floorMaps = (currentGroup?.maps ?? []).filter((x) => !asPlayers || x.data.visibility === "players");
  const maxScale = useMemo(() => deepestScale(all, map), [all, map]);
  const unnamed = t("maps.pins.unnamed");
  const placeName = (id: string | undefined) => targets.name(id ? { kind: "location", id } : undefined) ?? "";

  const onViewChange = (at: { x: number; y: number; zoom: number }, view: View, viewport: { width: number; height: number }) => {
    last.current = { view, viewport, at };
    const ids = levelsAt(all, map, view, viewport, floors)
      .map((l) => l.map.data.id)
      .join(">");
    setLevelKey(ids);
    void navigate({
      to: "/maps/$mapId",
      params: { mapId: m.id },
      search: (prev: Record<string, string | undefined>) => ({ ...prev, at: `${at.x.toFixed(4)},${at.y.toFixed(4)},${at.zoom.toFixed(3)}` }),
      replace: true,
    });
  };

  const zoomTo = (i: number) => {
    if (i === 0) return setFocus({ x: 0.5, y: 0.5, width: 1 / 0.8, key: `root-${Date.now()}` });
    const rect = groupRect(levels[i - 1]!, levels[i]!.group!);
    if (rect) setFocus({ x: rect.x / picture.width, y: rect.y / picture.height, width: rect.width / picture.width, key: `${i}-${Date.now()}` });
  };
  const zoomInto = (level: Level, group: NonNullable<Level["group"]>) => {
    const rect = groupRect(level, group);
    if (rect) setFocus({ x: rect.x / picture.width, y: rect.y / picture.height, width: (rect.width / picture.width) * 0.85, key: `${group.shown.data.id}-${Date.now()}` });
  };

  const pins = m.pins ?? [];
  const labels = m.labels ?? [];
  const visible = <T extends { visibility: string }>(list: T[]) => (asPlayers ? list.filter((x) => x.visibility === "players") : list);
  const select = (s: Selected) => {
    setSelected(s);
    const pin = s?.kind === "pin" ? pins.find((p) => p.id === s.id) : undefined;
    if (pin && !editing) setFocus({ x: pin.x, y: pin.y, key: `${pin.id}-${Date.now()}` });
    const area = s?.kind === "area" ? areas.find((a) => a.id === s.id) : undefined;
    if (area && !editing) setFocus({ ...centreOf(area.points), key: `${area.id}-${Date.now()}` });
  };
  // Measuring a route, setting the scale, drawing an area: points as fractions, flat.
  const [measuring, setMeasuring] = useState(false);
  const [measured, setMeasured] = useState<number[]>([]);
  const [scalePoints, setScalePoints] = useState<number[]>([]);
  const [areaDraft, setAreaDraft] = useState<number[]>([]);
  const scale = m.scale ?? scaleFromGrid(m.drawing);
  const areas = m.areas ?? [];

  const pick = (point: { x: number; y: number }) => {
    if (measuring) return setMeasured((r) => [...r, point.x, point.y]);
    if (editing && tool === "scale") return setScalePoints((p) => (p.length >= 4 ? [point.x, point.y] : [...p, point.x, point.y]));
    if (editing && tool === "area") return setAreaDraft((a) => [...a, point.x, point.y]);
    if (!editing || tool === "select" || tool === "place") return setSelected(null);
    const id = itemId();
    if (tool === "pin") {
      void updateMapItems(map, "pins", (list) => [...list, { id, x: point.x, y: point.y, visibility: "dm" }]);
      setSelected({ kind: "pin", id });
    } else {
      void updateMapItems(map, "labels", (list) => [...list, { id, x: point.x, y: point.y, text: t("maps.labels.new"), visibility: "players" }]);
      setSelected({ kind: "label", id });
    }
    setTool("select");
  };

  /** A map's pins and labels, read-only (a placed map's, seen through this one). */
  const itemsOf = (shown: StoredWorldMap, o: Overlay) => (
    <>
      {visible(shown.data.labels ?? []).map((l) => (
        <LabelMark key={l.id} label={l} overlay={o} pictureWidth={surfaceOf(shown.data)!.width} editing={false} selected={false} onSelect={() => {}} onMove={() => {}} />
      ))}
      {visible(shown.data.pins ?? []).map((p) => (
        <PinMarker key={p.id} pin={p} label={pinLabel(p, targets, unnamed)} overlay={o} editing={false} selected={selected?.kind === "pin" && selected.id === p.id} onSelect={() => setSelected({ kind: "pin", id: p.id })} onMove={() => {}} />
      ))}
    </>
  );

  const tools: { id: Tool; label: string; icon: ReactNode }[] = [
    { id: "select", label: t("maps.edit.select"), icon: <MousePointer2 /> },
    { id: "pin", label: t("maps.edit.pin"), icon: <MapPin /> },
    { id: "label", label: t("maps.edit.label"), icon: <Type /> },
    { id: "area", label: t("maps.edit.area"), icon: <Hexagon /> },
    { id: "scale", label: t("maps.edit.scale"), icon: <Ruler /> },
    { id: "place", label: t("maps.edit.place"), icon: <Layers /> },
  ];
  const finishArea = () => {
    if (areaDraft.length < 6) return;
    const id = itemId();
    void updateMapItems(map, "areas", (list) => [...list, { id, name: t("maps.areas.newName"), points: areaDraft as MapRegion["points"], visibility: "dm" }]);
    setAreaDraft([]);
    setTool("select");
    setSelected({ kind: "area", id });
  };
  const selectedArea = selected?.kind === "area" ? areas.find((a) => a.id === selected.id) : undefined;
  const selectedPin = selected?.kind === "pin" ? pins.find((p) => p.id === selected.id) : undefined;
  const selectedLabel = selected?.kind === "label" ? labels.find((l) => l.id === selected.id) : undefined;
  const placingMap = placing ? all.find((x) => x.data.id === placing.childId) : undefined;

  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="grid min-w-0 flex-[999_1_36rem] gap-2">
        {saveFailure && (
          <Banner tone="danger" icon={<CircleAlert />} title={t("maps.saveFailed", { message: saveFailure })} action={<Button size="sm" variant="ghost" onClick={dismissSaveFailure}>{t("common.dismiss")}</Button>} />
        )}
        <div className="flex flex-wrap items-center gap-2">
          {levels.length > 1 && (
            <nav aria-label={t("maps.atlas.where")} className="flex flex-wrap items-center gap-1">
              {levels.map((l, i) => (
                <span key={l.map.path} className="flex items-center gap-1">
                  {i > 0 && <span aria-hidden className="text-faint">›</span>}
                  <button
                    type="button"
                    aria-current={i === levels.length - 1 ? "location" : undefined}
                    onClick={() => zoomTo(i)}
                    className={cn("cursor-pointer rounded-md px-2 py-1 font-display", i === levels.length - 1 ? "bg-raised text-ink" : "text-muted hover:text-ink")}
                  >
                    {i === 0 ? m.name : placeName(l.map.data.locationId) || l.map.data.name}
                  </button>
                </span>
              ))}
            </nav>
          )}
          {currentGroup && floorMaps.length > 1 && (
            <div role="group" aria-label={t("maps.atlas.floors")} className="flex gap-1 rounded-lg border border-line bg-night p-1">
              {floorMaps.map((x) => (
                <button
                  key={x.path}
                  type="button"
                  aria-pressed={x.data.id === current.map.data.id}
                  onClick={() => setFloors((f) => ({ ...f, [currentGroup.locationId ?? ""]: x.data.id }))}
                  className={cn("cursor-pointer rounded-md px-2.5 py-1 text-sm", x.data.id === current.map.data.id ? "bg-raised text-ink" : "text-muted hover:text-ink")}
                >
                  {x.data.name}
                </button>
              ))}
            </div>
          )}
          <Button
            size="sm"
            className="ml-auto"
            aria-pressed={measuring}
            disabled={!scale}
            title={scale ? undefined : t("maps.measure.needsScale")}
            onClick={() => {
              setMeasuring((v) => !v);
              setMeasured([]);
            }}
          >
            <Ruler />
            {t("maps.measure.button")}
          </Button>
          {/* A player view shows only what's shared already. */}
          {!playerView && <Checkbox label={t("maps.atlas.asPlayers")} checked={asPlayers} onChange={(e) => setAsPlayers(e.target.checked)} />}
        </div>
        {editable && (
          <div className="flex flex-wrap items-center gap-2">
            {editing ? (
              <>
                <div role="group" aria-label={t("maps.edit.tools")} className="flex flex-wrap gap-1 rounded-lg border border-line bg-night p-1">
                  {tools.map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      aria-pressed={tool === x.id}
                      onClick={() => {
                        setTool(x.id);
                        if (x.id !== "place") setPlacing(null);
                        setAreaDraft([]);
                        setScalePoints([]);
                        setMeasuring(false);
                      }}
                      className={cn("flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm [&_svg]:size-4", tool === x.id ? "bg-raised text-ink shadow-[0_0_0_1px_var(--color-line-strong)]" : "text-muted hover:text-ink")}
                    >
                      {x.icon}
                      {x.label}
                    </button>
                  ))}
                </div>
                <span role="status" className="text-sm text-muted">
                  {t(`maps.edit.hints.${tool}`)}
                </span>
                {m.drawing && (
                  <Button
                    size="sm"
                    className="ml-auto"
                    onClick={() => {
                      const at = last.current;
                      const frame = at ? frameOfView(at.view, at.viewport, picture) : null;
                      setViewSubmap(frame ?? { x0: 0, y0: 0, x1: 1, y1: 1 });
                    }}
                  >
                    <Layers />
                    {t("maps.submap.ofView")}
                  </Button>
                )}
                <Button size="sm" variant="primary" className={m.drawing ? "" : "ml-auto"} onClick={() => (setEditing(false), setTool("select"), setPlacing(null))}>
                  {t("maps.edit.done")}
                </Button>
              </>
            ) : (
              <Button size="sm" onClick={() => setEditing(true)}>
                <MapPin />
                {t("maps.edit.start")}
              </Button>
            )}
          </div>
        )}
        <MapViewer
          key={m.picture?.asset ?? "drawing"}
          picture={{ ...picture, ...(m.picture ? { asset: m.picture.asset } : {}) }}
          {...(m.drawing ? { drawing: <DrawingView drawing={m.drawing} asPlayers={asPlayers} /> } : {})}
          label={t("maps.viewer.label", { name: m.name })}
          onPick={pick}
          maxScale={maxScale}
          {...(scale ? { scale } : {})}
          onViewChange={onViewChange}
          {...(focus ? { focus } : {})}
          {...(initial ? { initial } : {})}
          className={cn(editing && (tool === "pin" || tool === "label") && "cursor-crosshair", tall && "h-[calc(100dvh-13rem)] min-h-[24rem]")}
          overlay={(o) => (
            <>
              <PlacedMaps all={all} parent={map} overlay={o} floors={floors} asPlayers={asPlayers} placeName={placeName} items={itemsOf} {...(placing ? { skip: placing.childId } : {})} />
              {visible(areas).map((a) => (
                <AreaOver key={a.id} area={a} surface={picture} overlay={o} editing={editing && tool === "select"} selected={selected?.kind === "area" && selected.id === a.id} onSelect={() => setSelected({ kind: "area", id: a.id })} {...(editing ? {} : { onOpen: () => setSelected({ kind: "area", id: a.id }) })} />
              ))}
              {measuring && <LineOver points={measured} surface={picture} overlay={o} />}
              {editing && tool === "scale" && <LineOver points={scalePoints} surface={picture} overlay={o} color="#ffc966" />}
              {editing && tool === "area" && <LineOver points={areaDraft} surface={picture} overlay={o} closed={areaDraft.length >= 6} color="#c9b8ff" />}
              {visible(labels).map((l) => (
                <LabelMark
                  key={l.id}
                  label={l}
                  overlay={o}
                  pictureWidth={picture.width}
                  editing={editing && tool === "select"}
                  selected={selected?.kind === "label" && selected.id === l.id}
                  onSelect={() => setSelected({ kind: "label", id: l.id })}
                  onMove={(to) => void updateMapItems(map, "labels", (list) => list.map((x) => (x.id === l.id ? { ...x, ...to } : x)))}
                />
              ))}
              {visible(pins).map((p) => (
                <PinMarker
                  key={p.id}
                  pin={p}
                  label={pinLabel(p, targets, unnamed)}
                  overlay={o}
                  editing={editing && tool === "select"}
                  selected={selected?.kind === "pin" && selected.id === p.id}
                  onSelect={() => select({ kind: "pin", id: p.id })}
                  onMove={(to) => void updateMapItems(map, "pins", (list) => list.map((x) => (x.id === p.id ? { ...x, ...to } : x)))}
                />
              ))}
              {placing && placingMap && surfaceOf(placingMap.data) && (
                <PlacementEditor
                  parent={map}
                  child={placingMap}
                  placement={placing.placement}
                  opacity={placing.opacity}
                  overlay={o}
                  onChange={(placement) => setPlacing((x) => x && { ...x, placement })}
                  labels={{ move: t("maps.place.dragMove"), size: t("maps.place.dragSize"), turn: t("maps.place.dragTurn") }}
                />
              )}
            </>
          )}
        />
      </div>
      <aside aria-label={t("maps.pins.panel")} className="grid grid-cols-[minmax(0,1fr)] min-w-0 flex-[1_1_18rem] content-start gap-4 rounded-xl border border-line bg-surface p-4 md:max-w-[22rem]">
        {measuring && scale ? (
          <MeasurePanel points={measured} surface={picture} scale={scale} onUndo={() => setMeasured((r) => r.slice(0, -2))} onClear={() => setMeasured([])} onDone={() => (setMeasuring(false), setMeasured([]))} />
        ) : editing && tool === "scale" ? (
          <ScalePanel map={map} surface={picture} points={scalePoints} scale={scale} onClear={() => setScalePoints([])} />
        ) : editing && tool === "area" ? (
          <AreaDraftPanel points={areaDraft} onUndo={() => setAreaDraft((a) => a.slice(0, -2))} onFinish={finishArea} onCancel={() => (setAreaDraft([]), setTool("select"))} />
        ) : editing && selectedArea ? (
          <AreaInspector key={selectedArea.id} map={map} area={selectedArea} targets={targets} onDone={() => setSelected(null)} />
        ) : editing && tool === "place" ? (
          <PlacePanel
            map={map}
            all={all}
            placing={placing}
            placingMap={placingMap}
            placeName={placeName}
            centre={last.current?.at}
            onPlacing={setPlacing}
          />
        ) : editing && selectedPin ? (
          <PinInspector key={selectedPin.id} map={map} pin={selectedPin} targets={targets} onDone={() => setSelected(null)} />
        ) : editing && selectedLabel ? (
          <LabelInspector key={selectedLabel.id} map={map} label={selectedLabel} onDone={() => setSelected(null)} />
        ) : (
          <>
            {current.map.path !== map.path && (
              <p className="text-sm text-muted">
                {t("maps.atlas.lookingAt")}{" "}
                <Link to="/maps/$mapId" params={{ mapId: current.map.data.id }} className="text-arcane-ink underline-offset-4 hover:underline">
                  {current.map.data.name}
                </Link>
              </p>
            )}
            <OnThisMap map={current.map} targets={targets} selected={selected} onSelect={current.map.path === map.path ? select : setSelected} asPlayers={asPlayers} />
            <PlacesWithMaps level={current} all={all} floors={floors} asPlayers={asPlayers} placeName={placeName} onZoom={zoomInto} />
            {current.map.path === map.path && (
              <AreasList areas={visible(areas)} selectedId={selected?.kind === "area" ? selected.id : undefined} targets={targets} onSelect={(a) => select({ kind: "area", id: a.id })} />
            )}
          </>
        )}
      </aside>
      {viewSubmap && <SubMapDialog parent={map} frame={viewSubmap} onClose={() => setViewSubmap(null)} />}
    </div>
  );
}

/** The places on the map you're looking at that have their own map, to zoom into. */
function PlacesWithMaps({
  level,
  all,
  floors,
  asPlayers,
  placeName,
  onZoom,
}: {
  level: Level;
  all: StoredWorldMap[];
  floors: Record<string, string>;
  asPlayers: boolean;
  placeName: (id: string | undefined) => string;
  onZoom: (level: Level, group: NonNullable<Level["group"]>) => void;
}) {
  const { t } = useTranslation();
  const groups = childGroups(all, level.map, floors).filter((g) => !(asPlayers && g.shown.data.visibility === "dm"));
  if (!groups.length) return null;
  return (
    <section aria-labelledby="places-with-maps" className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <h2 id="places-with-maps" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
        {t("maps.atlas.placesWithMaps")}
      </h2>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        {groups.map((g) => {
          const name = placeName(g.locationId) || g.shown.data.name;
          return (
            <li key={g.shown.path} className="flex items-center gap-2 rounded-md bg-raised px-2.5 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-ink">{name}</span>
                <span className="block text-xs text-faint">{t("maps.atlas.mapCount", { count: g.maps.length })}</span>
              </span>
              <Button size="sm" variant="ghost" aria-label={t("maps.atlas.zoomInto", { name })} onClick={() => onZoom(level, g)}>
                <ZoomIn />
                {t("maps.atlas.zoomIn")}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Choosing a map to place on this one, and lining it up (also by keyboard, with these controls). */
function PlacePanel({
  map,
  all,
  placing,
  placingMap,
  placeName,
  centre,
  onPlacing,
}: {
  map: StoredWorldMap;
  all: StoredWorldMap[];
  placing: Placing | null;
  placingMap: StoredWorldMap | undefined;
  placeName: (id: string | undefined) => string;
  centre: { x: number; y: number; zoom: number } | undefined;
  onPlacing: (p: Placing | null) => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  // Not this map, and not one this map sits inside (a map can't be placed inside itself).
  const above = new Set<string>([map.data.id]);
  for (let cur = map.data.placement?.mapId; cur && !above.has(cur); cur = all.find((x) => x.data.id === cur)?.data.placement?.mapId) above.add(cur);
  const candidates = all.filter((x) => !above.has(x.data.id) && surfaceOf(x.data));
  const nameOf = (x: StoredWorldMap) => {
    const place = placeName(x.data.locationId);
    return place && place !== x.data.name ? `${place}: ${x.data.name}` : x.data.name;
  };

  if (!placing || !placingMap) {
    return (
      <section aria-labelledby="place-a-map" className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <h2 id="place-a-map" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
          {t("maps.place.title")}
        </h2>
        <p className="text-sm text-muted">{t("maps.place.intro")}</p>
        {candidates.length === 0 && <p className="text-sm text-faint">{t("maps.place.none")}</p>}
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          {candidates.map((x) => {
            const here = x.data.placement?.mapId === map.data.id;
            const elsewhere = x.data.placement && !here ? all.find((y) => y.data.id === x.data.placement?.mapId) : undefined;
            return (
              <li key={x.path}>
                <button
                  type="button"
                  onClick={() =>
                    onPlacing({
                      childId: x.data.id,
                      opacity: 0.6,
                      placement: here && x.data.placement ? x.data.placement : { mapId: map.data.id, x: centre?.x ?? 0.5, y: centre?.y ?? 0.5, width: Math.min(1, 0.3 / (centre?.zoom ?? 1)), rotation: 0 },
                    })
                  }
                  className="grid w-full cursor-pointer rounded-md bg-raised px-2.5 py-2 text-left text-sm hover:bg-surface"
                >
                  <span className="text-ink">{nameOf(x)}</span>
                  <span className="text-xs text-faint">{here ? t("maps.place.placedHere") : elsewhere ? t("maps.place.placedOn", { name: elsewhere.data.name }) : t("maps.place.notPlaced")}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  const p = placing.placement;
  const set = (next: Partial<MapPlacement>) => onPlacing({ ...placing, placement: { ...p, ...next } });
  const nudge = (dx: number, dy: number) => set({ x: Math.min(1, Math.max(0, p.x + dx)), y: Math.min(1, Math.max(0, p.y + dy)) });
  const step = 0.005;
  const placedHere = placingMap.data.placement?.mapId === map.data.id;
  const save = async (placement: MapPlacement | undefined) => {
    setBusy(true);
    await saveChanges(placingMap, { placement });
    setBusy(false);
    onPlacing(null);
  };

  return (
    <section aria-labelledby="placing" className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <h2 id="placing" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
        {t("maps.place.placing", { name: nameOf(placingMap) })}
      </h2>
      <p className="text-sm text-muted">{t("maps.place.how")}</p>
      <RangeField
        label={t("maps.place.seeThrough")}
        unit={t("maps.units.percent")}
        min={10}
        max={100}
        value={Math.round(placing.opacity * 100)}
        onChange={(value) => onPlacing({ ...placing, opacity: value / 100 })}
      />
      <RangeField
        label={t("maps.place.size")}
        unit={t("maps.units.percent")}
        min={0.5}
        max={100}
        step={0.5}
        value={Math.round(p.width * 200) / 2}
        onChange={(value) => set({ width: value / 100 })}
      />
      <RangeField
        label={t("maps.place.turn")}
        unit={t("maps.units.degrees")}
        min={-180}
        max={180}
        value={Math.round(p.rotation ?? 0)}
        onChange={(value) => set({ rotation: value })}
      />
      <div role="group" aria-label={t("maps.place.nudge")} className="flex flex-wrap gap-1">
        <Button size="icon" variant="ghost" aria-label={t("maps.place.nudgeLeft")} onClick={() => nudge(-step, 0)}>
          <ArrowLeft />
        </Button>
        <Button size="icon" variant="ghost" aria-label={t("maps.place.nudgeUp")} onClick={() => nudge(0, -step)}>
          <ArrowUp />
        </Button>
        <Button size="icon" variant="ghost" aria-label={t("maps.place.nudgeDown")} onClick={() => nudge(0, step)}>
          <ArrowDown />
        </Button>
        <Button size="icon" variant="ghost" aria-label={t("maps.place.nudgeRight")} onClick={() => nudge(step, 0)}>
          <ArrowRight />
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" disabled={busy} onClick={() => void save(p)}>
          {t("maps.place.save")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onPlacing(null)}>
          {t("common.cancel")}
        </Button>
        {placedHere && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void save(undefined)}>
            {t("maps.place.remove")}
          </Button>
        )}
      </div>
    </section>
  );
}

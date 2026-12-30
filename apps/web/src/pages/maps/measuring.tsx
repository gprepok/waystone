import type { MapRegion, MapScale } from "@waystone/schema";
import { Badge, Button, Checkbox, Select, TextArea, TextField, cn } from "@waystone/ui";
import { Map as MapIcon, Trash2, Undo2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { type StoredWorldMap, updateMapItems } from "../../data/maps";
import { saveChanges } from "../../data/save";
import { type Overlay } from "./MapViewer";
import { PACES, type Pace, UNITS, type Unit, formatLength, routeLength, scaleFrom, toMiles, travelDays, travelHours } from "./measure";
import { LinkSelect, NewPlaceButton, PIN_COLORS, type PinColor, PinLinkTo, type PinTargets } from "./pins";
import { Prose } from "../common";
import { SubMapDialog } from "./SubMapDialog";
import { frameOfArea } from "./submap";

/**
 * Measuring and areas on a map (PLANNING.md Phase 3b, M6): a route measured for its length and
 * travel time, the map's scale set from a known distance, and named areas (kingdoms, districts,
 * faction territory) drawn as outlines. Points are fractions of the map, as for pins.
 */

type Surface = { width: number; height: number };

/** Points (fractions, flat) as an SVG polyline's points, in the map's pixels. */
const toPixels = (points: number[], s: Surface) => {
  const out: string[] = [];
  for (let i = 0; i + 1 < points.length; i += 2) out.push(`${(points[i]! * s.width).toFixed(1)},${(points[i + 1]! * s.height).toFixed(1)}`);
  return out.join(" ");
};

/** A line through points over the map: a route being measured, the distance setting the scale, an area being drawn. */
export function LineOver({ points, surface, overlay, closed = false, color = "#ffffff" }: { points: number[]; surface: Surface; overlay: Overlay; closed?: boolean; color?: string }) {
  if (points.length < 2) return null;
  const dot = 5 / overlay.scale;
  const dots: [number, number][] = [];
  for (let i = 0; i + 1 < points.length; i += 2) dots.push([points[i]! * surface.width, points[i + 1]! * surface.height]);
  const Shape = closed ? "polygon" : "polyline";
  return (
    <svg data-testid="measure-line" viewBox={`0 0 ${surface.width} ${surface.height}`} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
      <Shape points={toPixels(points, surface)} fill={closed ? "rgb(165 133 255 / 0.15)" : "none"} stroke="#080919" strokeWidth={6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <Shape points={toPixels(points, surface)} fill="none" stroke={color} strokeWidth={3} strokeDasharray="10 6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      {dots.map(([x, y], i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the route's points, in order
        <circle key={i} cx={x} cy={y} r={dot} fill={color} stroke="#080919" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

/** The middle of an area's outline, to write its name at. */
function centreOf(points: number[]): { x: number; y: number } {
  let x = 0;
  let y = 0;
  const n = points.length / 2;
  for (let i = 0; i + 1 < points.length; i += 2) {
    x += points[i]!;
    y += points[i + 1]!;
  }
  return { x: x / n, y: y / n };
}

/** `onOpen`: outside edit mode, the area's name opens it (its outline doesn't, so the map still pans over it). */
export function AreaOver({ area, surface, overlay, selected, editing, onSelect, onOpen }: { area: MapRegion; surface: Surface; overlay: Overlay; selected: boolean; editing: boolean; onSelect: () => void; onOpen?: () => void }) {
  const color = PIN_COLORS[(area.color ?? "violet") as PinColor];
  const centre = centreOf(area.points);
  return (
    <>
      <svg viewBox={`0 0 ${surface.width} ${surface.height}`} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        <polygon
          data-area={area.id}
          points={toPixels(area.points, surface)}
          fill={color}
          fillOpacity={selected ? 0.3 : 0.16}
          stroke={color}
          strokeWidth={selected ? 4 : 2.5}
          strokeDasharray={area.visibility === "dm" ? "8 6" : undefined}
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
          style={{ pointerEvents: editing ? "auto" : "none", cursor: editing ? "pointer" : undefined }}
          onPointerDown={(e) => {
            if (!editing) return;
            e.stopPropagation();
            onSelect();
          }}
        />
      </svg>
      {onOpen && !editing ? (
        <button
          type="button"
          data-map-item
          aria-pressed={selected}
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
          className={cn("absolute cursor-pointer whitespace-nowrap rounded border-0 bg-night/70 px-1.5 py-0.5 text-xs font-bold tracking-[0.08em] uppercase hover:bg-night/90", selected && "ring-2 ring-arcane")}
          style={{ left: `${centre.x * 100}%`, top: `${centre.y * 100}%`, color, transform: `translate(-50%, -50%) scale(${1 / overlay.scale})` }}
        >
          {area.name}
        </button>
      ) : (
        <span
          aria-hidden
          className="pointer-events-none absolute whitespace-nowrap rounded bg-night/70 px-1.5 py-0.5 text-xs font-bold tracking-[0.08em] uppercase"
          style={{ left: `${centre.x * 100}%`, top: `${centre.y * 100}%`, color, transform: `translate(-50%, -50%) scale(${1 / overlay.scale})` }}
        >
          {area.name}
        </span>
      )}
    </>
  );
}

/** A measured route: its length and, far enough, its travel time at each pace; nearer, rounds of movement. */
export function MeasurePanel({ points, surface, scale, onUndo, onClear, onDone }: { points: number[]; surface: Surface; scale: MapScale; onUndo: () => void; onClear: () => void; onDone: () => void }) {
  const { t, i18n } = useTranslation();
  const length = routeLength(points, surface, scale);
  const miles = toMiles(length, scale.unit);
  const feet = miles * 5280;
  const hours = (h: number) => {
    const whole = Math.floor(h);
    const minutes = Math.round((h - whole) * 60);
    return whole ? (minutes ? t("maps.measure.hoursMinutes", { hours: whole, minutes }) : t("maps.measure.hours", { count: whole })) : t("maps.measure.minutes", { count: Math.max(1, minutes) });
  };
  return (
    <section aria-labelledby="measuring" className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <h2 id="measuring" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
        {t("maps.measure.title")}
      </h2>
      {points.length < 4 ? (
        <p className="text-sm text-muted">{t("maps.measure.how")}</p>
      ) : (
        <>
          <p role="status" className="font-display text-2xl text-ink">
            {formatLength(length, scale.unit, i18n.language)}
          </p>
          {miles >= 0.5 ? (
            <table className="w-full text-sm">
              <caption className="sr-only">{t("maps.measure.travel")}</caption>
              <thead className="text-left text-xs text-faint">
                <tr>
                  <th scope="col">{t("maps.measure.pace")}</th>
                  <th scope="col">{t("maps.measure.time")}</th>
                  <th scope="col">{t("maps.measure.days")}</th>
                </tr>
              </thead>
              <tbody>
                {(Object.keys(PACES) as Pace[]).map((pace) => (
                  <tr key={pace} className="border-t border-line">
                    <th scope="row" className="py-1.5 text-left font-normal text-ink">
                      {t(`maps.measure.paces.${pace}`, { mph: PACES[pace].mph })}
                    </th>
                    <td className="py-1.5 text-muted">{hours(travelHours(miles, pace))}</td>
                    <td className="py-1.5 text-muted">{t("maps.measure.dayCount", { count: Math.round(travelDays(miles, pace) * 10) / 10 })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-muted">{t("maps.measure.rounds", { count: Math.max(1, Math.ceil(feet / 30)) })}</p>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" disabled={points.length < 2} onClick={onUndo}>
          <Undo2 />
          {t("maps.measure.undo")}
        </Button>
        <Button size="sm" variant="ghost" disabled={points.length < 2} onClick={onClear}>
          {t("maps.measure.clear")}
        </Button>
        <Button size="sm" onClick={onDone}>
          {t("maps.pins.done")}
        </Button>
      </div>
    </section>
  );
}

/** Setting the map's scale: two points a known distance apart, and what that distance is. */
export function ScalePanel({ map, surface, points, scale, onClear }: { map: StoredWorldMap; surface: Surface; points: number[]; scale: MapScale | undefined; onClear: () => void }) {
  const { t, i18n } = useTranslation();
  const [distance, setDistance] = useState("");
  const [unit, setUnit] = useState<Unit>(map.data.scale?.unit ?? "mi");
  const next = points.length === 4 ? scaleFrom({ x: points[0]!, y: points[1]! }, { x: points[2]!, y: points[3]! }, surface, Number(distance), unit) : undefined;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!next) return;
    void saveChanges(map, { scale: next }).then(onClear);
  };
  return (
    <section aria-labelledby="map-scale" className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <h2 id="map-scale" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
        {t("maps.scale.title")}
      </h2>
      <p className="text-sm text-ink">
        {scale ? t("maps.scale.now", { width: formatLength(scale.width, scale.unit, i18n.language) }) : t("maps.scale.none")}
        {!map.data.scale && scale && <span className="block text-xs text-faint">{t("maps.scale.fromGrid")}</span>}
      </p>
      <p className="text-sm text-muted">{points.length < 4 ? t("maps.scale.how") : t("maps.scale.howFar")}</p>
      {points.length === 4 && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
          <TextField className="w-28" label={t("maps.scale.distance")} type="number" min={0} step="any" value={distance} onChange={(e) => setDistance(e.target.value)} autoFocus />
          <Select className="w-24" label={t("maps.scale.unit")} value={unit} onChange={(e) => setUnit(e.target.value as Unit)} options={UNITS.map((u) => ({ value: u, label: t(`maps.units.${u}`) }))} />
          <Button size="sm" type="submit" variant="primary" disabled={!next}>
            {t("maps.scale.set")}
          </Button>
        </form>
      )}
      <div className="flex flex-wrap gap-2">
        {points.length > 0 && (
          <Button size="sm" variant="ghost" onClick={onClear}>
            {t("maps.scale.again")}
          </Button>
        )}
        {map.data.scale && (
          <Button size="sm" variant="ghost" onClick={() => void saveChanges(map, { scale: undefined })}>
            {t("maps.scale.remove")}
          </Button>
        )}
      </div>
    </section>
  );
}

/** An area being drawn: click around it, then finish. */
export function AreaDraftPanel({ points, onUndo, onFinish, onCancel }: { points: number[]; onUndo: () => void; onFinish: () => void; onCancel: () => void }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="new-area" className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <h2 id="new-area" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
        {t("maps.areas.new")}
      </h2>
      <p className="text-sm text-muted">{t("maps.areas.how", { count: points.length / 2 })}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" disabled={points.length < 6} onClick={onFinish}>
          {t("maps.areas.finish")}
        </Button>
        <Button size="sm" variant="ghost" disabled={points.length < 2} onClick={onUndo}>
          <Undo2 />
          {t("maps.measure.undo")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
      </div>
    </section>
  );
}

export function AreaInspector({ map, area, targets, onDone }: { map: StoredWorldMap; area: MapRegion; targets: PinTargets; onDone: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(area.name);
  const [note, setNote] = useState(area.note ?? "");
  const [submap, setSubmap] = useState(false);
  const change = (fn: (a: MapRegion) => MapRegion | null) =>
    void updateMapItems(map, "areas", (list) => list.flatMap((a) => (a.id === area.id ? [fn(a)].filter((x): x is MapRegion => x !== null) : [a])));
  return (
    <section aria-label={t("maps.areas.editing")} className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <h2 className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("maps.areas.area")}</h2>
      <TextField label={t("fields.name")} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== area.name && change((a) => ({ ...a, name: name.trim() }))} />
      <LinkSelect
        link={area.link}
        targets={targets}
        onChange={(link) =>
          change((a) => {
            const { link: _, ...rest } = a;
            return link ? { ...rest, link } : rest;
          })
        }
      />
      {/* An area is more often a region than a building: the name's kept unless it's still the default. */}
      <NewPlaceButton map={map} name={name.trim() === t("maps.areas.newName") ? "" : name.trim()} type="region" onCreated={(link) => change((a) => ({ ...a, link }))} />
      <fieldset className="grid gap-1.5">
        <legend className="mb-1 text-sm font-medium text-ink">{t("maps.pins.color")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(PIN_COLORS) as PinColor[]).map((key) => {
            const on = (area.color ?? "violet") === key;
            return <button key={key} type="button" aria-label={t(`maps.pins.colors.${key}`)} aria-pressed={on} onClick={() => change((a) => ({ ...a, color: key }))} className={cn("size-9 cursor-pointer rounded-full border-2", on ? "border-white ring-2 ring-arcane" : "border-transparent")} style={{ background: PIN_COLORS[key] }} />;
          })}
        </div>
      </fieldset>
      <TextArea
        label={t("maps.pins.note")}
        value={note}
        rows={3}
        maxLength={2000}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() =>
          note !== (area.note ?? "") &&
          change((a) => {
            const { note: _, ...rest } = a;
            return note.trim() ? { ...rest, note } : rest;
          })
        }
      />
      <Checkbox label={t("maps.pins.playersSee")} checked={area.visibility === "players"} onChange={(e) => change((a) => ({ ...a, visibility: e.target.checked ? "players" : "dm" }))} />
      {map.data.drawing && frameOfArea(area.points) && (
        <Button size="sm" variant="secondary" className="justify-self-start" onClick={() => setSubmap(true)}>
          <MapIcon />
          {t("maps.submap.ofArea")}
        </Button>
      )}
      {submap && (
        <SubMapDialog
          parent={map}
          frame={frameOfArea(area.points)!}
          name={area.name === t("maps.areas.newName") ? "" : area.name}
          locationId={area.link?.kind === "location" ? area.link.id : undefined}
          // The area stands for the new map's place, unless it already stands for something.
          onCreated={(id) => !area.link && change((a) => ({ ...a, link: { kind: "location", id } }))}
          onClose={() => setSubmap(false)}
        />
      )}
      <div className="flex flex-wrap justify-between gap-2">
        <Button size="sm" variant="ghost" onClick={() => (change(() => null), onDone())}>
          <Trash2 />
          {t("maps.areas.remove")}
        </Button>
        <Button size="sm" onClick={onDone}>
          {t("maps.pins.done")}
        </Button>
      </div>
    </section>
  );
}

/** The map's areas, beside it; the one chosen shows its note and what it stands for, as a pin does. */
export function AreasList({ areas, selectedId, targets, onSelect }: { areas: MapRegion[]; selectedId?: string | undefined; targets: PinTargets; onSelect: (a: MapRegion) => void }) {
  const { t } = useTranslation();
  if (!areas.length) return null;
  const chosen = areas.find((a) => a.id === selectedId);
  return (
    <section aria-labelledby="map-areas" className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <h2 id="map-areas" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
        {t("maps.areas.title")}
      </h2>
      {chosen && (
        <div className="grid gap-2 rounded-lg border border-arcane/50 bg-raised p-3">
          <p className="font-bold text-ink">{chosen.name}</p>
          {chosen.note && <Prose text={chosen.note} />}
          {chosen.link && targets.name(chosen.link) && (
            <PinLinkTo link={chosen.link} className="w-fit text-sm text-arcane-ink underline-offset-4 hover:underline">
              {t("maps.pins.open", { name: targets.name(chosen.link) })}
            </PinLinkTo>
          )}
        </div>
      )}
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        {areas.map((a) => (
          <li key={a.id}>
            <button type="button" aria-pressed={a.id === selectedId} onClick={() => onSelect(a)} className="flex w-full cursor-pointer items-center gap-2.5 rounded-md bg-raised px-2.5 py-2 text-left text-sm hover:bg-surface">
              <span aria-hidden className="size-3 shrink-0 rounded-sm" style={{ background: PIN_COLORS[(a.color ?? "violet") as PinColor] }} />
              <span title={a.name} className="min-w-0 flex-1 truncate text-ink">{a.name}</span>
              {a.link && <span className="text-xs text-faint">{t(`maps.pins.kinds.${a.link.kind}`)}</span>}
              {a.visibility === "dm" && <Badge>{t("common.dmOnly")}</Badge>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export { centreOf };

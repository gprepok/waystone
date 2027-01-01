import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import type { MapScale } from "@waystone/schema";
import { Button, cn } from "@waystone/ui";
import { ArrowLeft, Map as MapIcon, Printer } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocations } from "../../data/locations";
import { type WorldMap, surfaceOf, useMaps } from "../../data/maps";
import { useIsPlayerView } from "../../library";
import { CardGridSkeleton, EmptyState, LoadError } from "../common";
import { AreaOver } from "./measuring";
import type { Overlay } from "./MapViewer";
import { formatLength, niceLength, scaleFromGrid } from "./measure";
import { LabelMark, PIN_COLORS, type PinColor, pinLabel, usePinTargets } from "./pins";
import { MapSurface } from "./surface";

const route = getRouteApi("/maps/$mapId/print");

/**
 * A map to print (PLANNING.md Phase 3b, M8): the map with its labels and areas, its pins as
 * numbers with a key beside it, and a scale bar, on a page of the map's shape. The players'
 * version (the default) leaves out everything DM-only; the DM's has it all.
 */
export function PrintMap() {
  const { t } = useTranslation();
  const { mapId } = route.useParams();
  const search = route.useSearch() as { version?: string };
  const navigate = useNavigate();
  const playerView = useIsPlayerView();
  const maps = useMaps();
  const locations = useLocations();
  if (maps.status === "loading") return <CardGridSkeleton count={1} />;
  if (maps.status === "error") return <LoadError error={maps.error} />;
  const map = maps.docs.find((m) => m.data.id === mapId);
  if (!map || !surfaceOf(map.data)) return <EmptyState icon={<MapIcon />} title={t("maps.title")} body={t("maps.notFound")} />;
  // A player view has nothing DM-only to show.
  const forDm = !playerView && search.version === "dm";
  const place = locations.status === "ready" ? locations.docs.find((l) => l.data.id === map.data.locationId) : undefined;
  const setVersion = (dm: boolean) => void navigate({ to: "/maps/$mapId/print", params: { mapId }, search: dm ? { version: "dm" } : {}, replace: true });
  return <Sheet map={map.data} placeName={place?.data.name} forDm={forDm} playerView={playerView} onVersion={setVersion} />;
}

function Sheet({ map, placeName, forDm, playerView, onVersion }: { map: WorldMap; placeName?: string; forDm: boolean; playerView: boolean; onVersion: (dm: boolean) => void }) {
  const { t, i18n } = useTranslation();
  const targets = usePinTargets(map.worldId);
  const surface = surfaceOf(map)!;
  const shared = <T extends { visibility: string }>(list: T[] | undefined) => (list ?? []).filter((x) => forDm || x.visibility === "players");
  const pins = shared(map.pins);
  const labels = shared(map.labels);
  const areas = shared(map.areas);
  const scale = map.scale ?? scaleFromGrid(map.drawing);
  const landscape = surface.width >= surface.height;
  const unnamed = t("maps.pins.unnamed");

  return (
    <div className="print-sheet fixed inset-0 z-50 overflow-y-auto bg-white text-[#1d1a14]">
      {/* The page's shape follows the map's. */}
      <style>{`@media print { @page { size: ${landscape ? "landscape" : "portrait"}; margin: 10mm; } }`}</style>
      <div className="print-hide sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-black/10 bg-white/95 px-6 py-3">
        <Link to="/maps/$mapId" params={{ mapId: map.id }} className="inline-flex items-center gap-1 text-sm text-[#4b3aa0] hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {map.name}
        </Link>
        {!playerView && (
          <div role="group" aria-label={t("maps.print.version")} className="flex gap-1 rounded-lg border border-black/15 p-1">
            {[false, true].map((dm) => (
              <button
                key={String(dm)}
                type="button"
                aria-pressed={forDm === dm}
                onClick={() => onVersion(dm)}
                className={cn("cursor-pointer rounded-md px-3 py-1 text-sm", forDm === dm ? "bg-[#1d1a14] text-white" : "text-[#4a4438] hover:bg-black/5")}
              >
                {dm ? t("maps.print.dm") : t("maps.print.players")}
              </button>
            ))}
          </div>
        )}
        <span className="text-sm text-[#4a4438]">{forDm ? t("maps.print.dmHint") : t("maps.print.playersHint")}</span>
        <Button className="ml-auto" variant="primary" onClick={() => window.print()}>
          <Printer />
          {t("maps.print.print")}
        </Button>
      </div>

      <article aria-label={t("maps.print.label", { name: map.name })} className="mx-auto grid max-w-[1400px] gap-4 px-6 py-6">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="font-display text-3xl">{map.name}</h1>
          {placeName && placeName !== map.name && <p className="text-[#4a4438]">{placeName}</p>}
        </header>
        <FittedMap asPlayers={!forDm} map={map} surface={surface}>
          {(o) => (
            <>
              {areas.map((a) => (
                <AreaOver key={a.id} area={a} surface={surface} overlay={o} selected={false} editing={false} onSelect={() => {}} />
              ))}
              {labels.map((l) => (
                <LabelMark key={l.id} label={l} overlay={o} pictureWidth={surface.width} editing={false} selected={false} onSelect={() => {}} onMove={() => {}} />
              ))}
              {pins.map((p, i) => (
                <span
                  key={p.id}
                  aria-hidden
                  className="absolute grid size-7 place-items-center rounded-full border-2 border-white text-sm font-bold text-[#1d1a14] shadow"
                  style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, background: PIN_COLORS[(p.color ?? "violet") as PinColor], transform: `translate(-50%, -50%) scale(${1 / o.scale})` }}
                >
                  {i + 1}
                </span>
              ))}
              {scale && <ScaleBar scale={scale} surface={surface} overlay={o} locale={i18n.language} />}
            </>
          )}
        </FittedMap>
        {pins.length > 0 && (

            <ol aria-label={t("maps.print.key")} className="grid flex-1 grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-x-6 gap-y-1 text-sm">
              {pins.map((p, i) => (
                <li key={p.id} className="flex gap-2">
                  <span className="font-bold">{i + 1}</span>
                  <span>
                    {pinLabel(p, targets, unnamed)}
                    {p.note && <span className="text-[#4a4438]"> · {p.note}</span>}
                  </span>
                </li>
              ))}
            </ol>
        )}
      </article>
    </div>
  );
}

/** The map at its own pixels, scaled to the sheet's width, with what goes over it. */
function FittedMap({ map, surface, asPlayers, children }: { map: WorldMap; surface: { width: number; height: number }; asPlayers: boolean; children: (o: Overlay) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth || 800);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const k = width / surface.width;
  const overlay: Overlay = { scale: k, view: { scale: k, x: 0, y: 0 }, viewport: { width, height: surface.height * k }, toMap: () => ({ x: 0, y: 0 }) };
  return (
    <div ref={box} data-testid="print-map" className="relative w-full overflow-hidden border border-black/20" style={{ aspectRatio: `${surface.width} / ${surface.height}` }}>
      <div className="absolute top-0 left-0 origin-top-left" style={{ width: surface.width, height: surface.height, transform: `scale(${k})` }}>
        {/* The whole picture: printing is worth its full size. */}
        <MapSurface map={map} shownWidth={Number.POSITIVE_INFINITY} asPlayers={asPlayers} />
        {children(overlay)}
      </div>
    </div>
  );
}

/** A scale bar in the map's corner: a round length, at most a fifth of the map's width. */
function ScaleBar({ scale, surface, overlay, locale }: { scale: MapScale; surface: { width: number; height: number }; overlay: Overlay; locale: string }) {
  const { t } = useTranslation();
  const length = niceLength(scale.width / 5);
  const k = 1 / overlay.scale;
  return (
    <figure
      aria-label={t("maps.print.scale")}
      className="absolute grid justify-items-start rounded bg-white/85 text-[#1d1a14]"
      style={{ left: 16 * k, bottom: 16 * k, padding: `${4 * k}px ${8 * k}px`, gap: 2 * k, fontSize: 13 * k }}
    >
      <span aria-hidden className="block border-x-2 border-b-2 border-[#1d1a14]" style={{ width: (length / scale.width) * surface.width, height: 8 * k, borderWidth: `0 ${2 * k}px ${2 * k}px` }} />
      <figcaption>{formatLength(length, scale.unit, locale)}</figcaption>
    </figure>
  );
}

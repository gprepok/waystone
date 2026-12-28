import { Link } from "@tanstack/react-router";
import type { MapPin } from "@waystone/schema";
import { Button, Card, cn } from "@waystone/ui";
import { Footprints, MapPin as MapPinIcon, Swords, Users } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { advance, updateClock } from "../../data/clock";
import { useLocations } from "../../data/locations";
import { surfaceOf, useMaps } from "../../data/maps";
import type { StoredSession } from "../../data/sessions";
import type { StoredCampaign } from "../../data/worlds";
import { DrawingView } from "../maps/drawing";
import { MapViewer } from "../maps/MapViewer";
import { PACES, type Pace, formatLength, routeLength, scaleFromGrid, toMiles, travelHours } from "../maps/measure";
import { LineOver } from "../maps/measuring";
import { partyOnMap } from "../maps/party";
import { LabelMark, PinLinkTo, PinMarker, pinLabel, usePinTargets } from "../maps/pins";
import { runPlayAction } from "./playActions";

type Log = (type: string, data: Record<string, unknown>) => void;

/**
 * Play's mini map (PLANNING.md Phase 3b, M7): the party on the map of where they are. A place's
 * pin moves them there, an encounter's pin starts its fight, and travelling along a route moves
 * the clock by the time it takes at the pace chosen, and the party to where it ends.
 */
export function MiniMap({ session, campaign, editable, onLog }: { session: StoredSession; campaign: StoredCampaign; editable: boolean; onLog: Log }) {
  const { t, i18n } = useTranslation();
  const maps = useMaps(campaign.data.worldId);
  const locations = useLocations(campaign.data.worldId);
  const targets = usePinTargets(campaign.data.worldId);
  const [selected, setSelected] = useState<string | null>(null);
  const [travelling, setTravelling] = useState(false);
  const [route, setRoute] = useState<number[]>([]);
  const [destination, setDestination] = useState<MapPin | null>(null);
  const [pace, setPace] = useState<Pace>("normal");
  const [busy, setBusy] = useState(false);

  if (maps.status !== "ready" || locations.status !== "ready" || !campaign.data.partyLocationId) return null;
  const found = partyOnMap(maps.docs, locations.docs, campaign.data.partyLocationId);
  if (!found) {
    return (
      <Card className="grid gap-1">
        <h2 className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("play.map.title")}</h2>
        <p className="text-sm text-faint">{t("play.map.none")}</p>
      </Card>
    );
  }
  const { map, at } = found;
  const m = map.data;
  const surface = surfaceOf(m)!;
  const scale = m.scale ?? scaleFromGrid(m.drawing);
  const pins = m.pins ?? [];
  const pin = pins.find((p) => p.id === selected);
  const unnamed = t("maps.pins.unnamed");
  const fighting = Boolean(session.data.fight);
  const fromHere = at ? [at.x, at.y] : [];
  const path = [...fromHere, ...route, ...(destination ? [destination.x, destination.y] : [])];
  const length = scale && path.length >= 4 ? routeLength(path, surface, scale) : 0;
  const miles = scale ? toMiles(length, scale.unit) : 0;
  // The time it takes, to the next 10 minutes.
  const minutes = miles > 0 ? Math.max(10, Math.round((travelHours(miles, pace) * 60) / 10) * 10) : 0;

  const stopTravel = () => {
    setTravelling(false);
    setRoute([]);
    setDestination(null);
  };
  const travel = async () => {
    setBusy(true);
    const to = await updateClock(campaign, (c) => advance(c, minutes));
    const name = destination ? pinLabel(destination, targets, unnamed) : undefined;
    onLog("travel", { ...(name ? { to: name } : {}), ...(destination?.link?.kind === "location" ? { locationId: destination.link.id } : {}), distance: length, unit: scale!.unit, pace, minutes, clock: to });
    if (destination?.link?.kind === "location") runPlayAction("moveTo", destination.link.id);
    setBusy(false);
    stopTravel();
  };
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const time = hours ? (rest ? t("maps.measure.hoursMinutes", { hours, minutes: rest }) : t("maps.measure.hours", { count: hours })) : t("maps.measure.minutes", { count: rest });

  return (
    <section aria-labelledby="play-map">
      <Card className="grid gap-2 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="play-map" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
            {t("play.map.title")} · {m.name}
          </h2>
          <Link to="/maps/$mapId" params={{ mapId: m.id }} className="text-sm text-arcane-ink underline-offset-4 hover:underline">
            {t("play.map.open")}
          </Link>
        </div>
        <MapViewer
          key={m.id}
          picture={{ ...surface, ...(m.picture ? { asset: m.picture.asset } : {}) }}
          {...(m.drawing ? { drawing: <DrawingView drawing={m.drawing} /> } : {})}
          {...(scale ? { scale } : {})}
          {...(at ? { focus: { ...at, key: `${m.id}-${at.x}-${at.y}` } } : {})}
          label={t("play.map.label", { name: m.name })}
          className="h-60"
          onPick={(p) => (travelling ? setRoute((r) => [...r, p.x, p.y]) : setSelected(null))}
          overlay={(o) => (
            <>
              {(m.labels ?? []).map((l) => (
                <LabelMark key={l.id} label={l} overlay={o} pictureWidth={surface.width} editing={false} selected={false} onSelect={() => {}} onMove={() => {}} />
              ))}
              {pins.map((p) => (
                <PinMarker
                  key={p.id}
                  pin={p}
                  label={pinLabel(p, targets, unnamed)}
                  overlay={o}
                  editing={false}
                  selected={selected === p.id || destination?.id === p.id}
                  onSelect={() => (travelling ? setDestination(p) : setSelected(p.id))}
                  onMove={() => {}}
                />
              ))}
              {travelling && <LineOver points={path} surface={surface} overlay={o} />}
              {at && (
                <span
                  role="img"
                  aria-label={t("play.map.party")}
                  className="pointer-events-none absolute grid size-8 place-items-center rounded-full border-2 border-white bg-arcane-strong text-white shadow-glow [&_svg]:size-4"
                  style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, transform: `translate(-50%, -50%) scale(${1 / o.scale})` }}
                >
                  <Users aria-hidden />
                </span>
              )}
            </>
          )}
        />

        {travelling ? (
          <div role="group" aria-label={t("play.map.travel")} className="grid gap-2 rounded-md bg-raised p-2.5 text-sm">
            <p className="text-muted">{destination ? t("play.map.travelTo", { name: pinLabel(destination, targets, unnamed) }) : t("play.map.travelHow")}</p>
            <div role="group" aria-label={t("maps.measure.pace")} className="flex flex-wrap gap-1">
              {(Object.keys(PACES) as Pace[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={pace === p}
                  onClick={() => setPace(p)}
                  className={cn("cursor-pointer rounded-md border px-2 py-1 text-xs", pace === p ? "border-arcane bg-arcane/20 text-ink" : "border-line text-muted hover:text-ink")}
                >
                  {t(`maps.measure.paces.${p}`, { mph: PACES[p].mph })}
                </button>
              ))}
            </div>
            {length > 0 && scale && (
              <p role="status" className="text-ink">
                {t("play.map.trip", { distance: formatLength(length, scale.unit, i18n.language), time })}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" disabled={!minutes || busy} onClick={() => void travel()}>
                <Footprints />
                {t("play.map.go")}
              </Button>
              <Button size="sm" variant="ghost" onClick={stopTravel}>
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        ) : pin ? (
          <div className="grid gap-2 rounded-md bg-raised p-2.5 text-sm">
            <p className="font-bold text-ink">{pinLabel(pin, targets, unnamed)}</p>
            <div className="flex flex-wrap gap-2">
              {editable && pin.link?.kind === "location" && pin.link.id !== campaign.data.partyLocationId && (
                <Button size="sm" onClick={() => (runPlayAction("moveTo", pin.link!.id), setSelected(null))}>
                  <MapPinIcon />
                  {t("play.map.moveHere")}
                </Button>
              )}
              {editable && pin.link?.kind === "encounter" && !fighting && (
                <Button size="sm" variant="primary" onClick={() => (runPlayAction("startEncounter", pin.link!.id), setSelected(null))}>
                  <Swords />
                  {t("fight.start")}
                </Button>
              )}
              {pin.link && targets.name(pin.link) && (
                <PinLinkTo link={pin.link} className="self-center text-arcane-ink underline-offset-4 hover:underline">
                  {t("maps.pins.open", { name: targets.name(pin.link) })}
                </PinLinkTo>
              )}
            </div>
          </div>
        ) : (
          editable && (
            <Button size="sm" variant="ghost" className="justify-self-start" disabled={!at || !scale} title={!scale ? t("maps.measure.needsScale") : undefined} onClick={() => setTravelling(true)}>
              <Footprints />
              {t("play.map.travel")}
            </Button>
          )
        )}
      </Card>
    </section>
  );
}

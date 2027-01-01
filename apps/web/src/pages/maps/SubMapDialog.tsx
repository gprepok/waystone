import { useNavigate } from "@tanstack/react-router";
import { Button, Dialog, Select, TextField } from "@waystone/ui";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { LOCATION_TYPES, type LocationType, createLocation, placeOptions, useLocations } from "../../data/locations";
import { type StoredWorldMap, createMap, useMaps } from "../../data/maps";
import { worldFolder } from "../../data/paths";
import { useWorlds } from "../../data/worlds";
import { StorageError } from "../../storage";
import { scaleFromGrid } from "./measure";
import type { MapDrawing } from "@waystone/schema";
import { MapKindField } from "./components";
import { drawingDefaults } from "./drawing";
import { type Frame, subDrawing, subPlacement, subScale } from "./submap";

/** "A new place" in the Map of list. */
const NEW = "__new";

/**
 * Make a map of part of a drawn map (an area, or what the view shows): of a place, existing or
 * new, with the shapes inside the frame scaled up, placed on the parent where the frame was.
 * Opens the new map's drawing page. `onCreated` hears which place it's of (an area can link to it).
 */
export function SubMapDialog({
  parent,
  frame,
  name: presetName,
  locationId: presetPlace,
  onCreated,
  onClose,
}: {
  parent: StoredWorldMap;
  frame: Frame;
  name?: string | undefined;
  locationId?: string | undefined;
  onCreated?: (locationId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const p = parent.data;
  const worlds = useWorlds();
  const locations = useLocations(p.worldId);
  const maps = useMaps(p.worldId);
  const [place, setPlace] = useState(presetPlace ?? NEW);
  const [placeName, setPlaceName] = useState(presetName ?? "");
  const [type, setType] = useState<LocationType>("city");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<NonNullable<MapDrawing["kind"]>>(p.drawing?.kind ?? "outdoor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const world = worlds.status === "ready" ? worlds.docs.find((w) => w.data.id === p.worldId) : undefined;
  const places = locations.status === "ready" ? locations.docs : [];
  const placeLabel = place === NEW ? placeName.trim() : places.find((l) => l.data.id === place)?.data.name;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!world || !p.drawing) return;
    setBusy(true);
    setError(null);
    try {
      // A new place sits inside the place the parent map shows.
      const locationId =
        place === NEW ? (await createLocation(world, { name: placeName.trim(), type, ...(p.locationId ? { parentId: p.locationId } : {}) })).data.id : place || undefined;
      const scale = subScale(p.scale ?? scaleFromGrid(p.drawing), frame);
      const map = await createMap(
        { folder: worldFolder(world.path), id: p.worldId },
        {
          name: name.trim() || placeLabel || t("maps.submap.defaultName"),
          ...(locationId ? { locationId } : {}),
          drawing: withKind(subDrawing(p.drawing, frame), kind),
          placement: subPlacement(p.id, frame),
          ...(scale ? { scale } : {}),
        },
        maps.status === "ready" ? maps.docs : [],
      );
      if (locationId) onCreated?.(locationId);
      onClose();
      void navigate({ to: "/maps/$mapId/draw", params: { mapId: map.data.id } });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t("maps.submap.title")} description={t("maps.submap.description", { name: p.name })}>
      <form onSubmit={submit} className="grid gap-4">
        <Select
          label={t("maps.of")}
          value={place}
          onChange={(e) => setPlace(e.target.value)}
          options={[{ value: NEW, label: t("maps.submap.newPlace") }, ...placeOptions(places, t("maps.wholeWorldShort")).filter((o) => o.value !== "")]}
        />
        {place === NEW && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label={t("maps.submap.placeName")} placeholder={t("locations.namePlaceholder")} value={placeName} onChange={(e) => setPlaceName(e.target.value)} required maxLength={200} autoFocus />
            <Select label={t("locations.type")} value={type} onChange={(e) => setType(e.target.value as LocationType)} options={LOCATION_TYPES.map((lt) => ({ value: lt, label: t(`locations.types.${lt}`) }))} />
          </div>
        )}
        <TextField label={t("maps.submap.mapName")} placeholder={placeLabel || t("maps.submap.defaultName")} hint={t("maps.submap.mapNameHint")} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} error={error ?? undefined} />
        <MapKindField value={kind} onChange={setKind} />
        <p className="text-sm text-muted">{t("maps.submap.how")}</p>
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !world || (place === NEW && !placeName.trim())}>
            {t("maps.submap.create")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** The new map's kind: inside a building or a dungeon, it keeps the parent's grid (or gets a 5 ft one) on grid paper or stone. */
function withKind(drawing: MapDrawing, kind: NonNullable<MapDrawing["kind"]>): MapDrawing {
  if (kind === "outdoor") return { ...drawing, kind };
  const start = drawingDefaults(kind);
  return { ...drawing, kind, background: start.background, grid: drawing.grid && drawing.grid.kind !== "none" ? drawing.grid : start.grid };
}

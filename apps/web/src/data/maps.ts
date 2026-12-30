import type { MapDocument, MapDrawing, MapPlacement, MapScale, Picture } from "@waystone/schema";
import { useEffect, useMemo, useState } from "react";
import { StorageError, type StoredDocument, type TrashItem, storage } from "../storage";
import { type CollectionState, announceWrite, useCollection } from "./collection";
import { newId, nowTimestamp } from "./ids";
import { saveChanges } from "./save";

/**
 * A world's maps (PLANNING.md Phase 3b, M2): each a picture of one location (or of the whole
 * world), several per location allowed (floors, later versions), the first by `order` its default.
 */

export type WorldMap = MapDocument & { [key: string]: unknown };
export type StoredWorldMap = StoredDocument<WorldMap>;

/** A map's size in its own pixels: its picture's, or its drawing's (a drawing over a picture has the picture's). */
export interface Surface {
  width: number;
  height: number;
}

export function surfaceOf(map: WorldMap): Surface | undefined {
  if (map.picture) return { width: map.picture.width, height: map.picture.height };
  if (map.drawing) return { width: map.drawing.width, height: map.drawing.height };
  return undefined;
}

/** `worlds/<world>/maps/<id>.json`. */
export const MAP_FILE = /^worlds\/[^/]+\/maps\/[^/]+\.json$/;

/** A place's maps in their order (the first is its default), then by name. */
export const byOrder = (a: StoredWorldMap, b: StoredWorldMap) =>
  (a.data.order ?? 0) - (b.data.order ?? 0) || a.data.name.localeCompare(b.data.name, undefined, { sensitivity: "base" });

/** Every map in the library (or one world's). */
export function useMaps(worldId?: string): CollectionState<WorldMap> {
  const state = useCollection<WorldMap>("worlds", MAP_FILE, "map");
  return useMemo(() => {
    if (state.status !== "ready") return state;
    return { status: "ready", docs: state.docs.filter((m) => !worldId || m.data.worldId === worldId).sort(byOrder) };
  }, [state, worldId]);
}

/** The maps of one place (`undefined`: of the whole world), its default first. */
export function mapsOf(maps: StoredWorldMap[], locationId: string | undefined): StoredWorldMap[] {
  return maps.filter((m) => m.data.locationId === locationId).sort(byOrder);
}

export async function createMap(
  world: { folder: string; id: string },
  fields: { name: string; locationId?: string; picture?: Picture; drawing?: MapDrawing; placement?: MapPlacement; scale?: MapScale },
  existing: StoredWorldMap[],
): Promise<StoredWorldMap> {
  const now = nowTimestamp();
  const siblings = mapsOf(existing, fields.locationId);
  const data: WorldMap = {
    kind: "map",
    schemaVersion: 1,
    id: newId(),
    worldId: world.id,
    name: fields.name,
    ...(fields.locationId ? { locationId: fields.locationId } : {}),
    ...(fields.picture ? { picture: fields.picture } : {}),
    ...(fields.drawing ? { drawing: fields.drawing } : {}),
    ...(fields.placement ? { placement: fields.placement } : {}),
    ...(fields.scale ? { scale: fields.scale } : {}),
    order: siblings.length ? Math.max(...siblings.map((m) => m.data.order ?? 0)) + 1 : 0,
    visibility: "dm",
    createdAt: now,
    updatedAt: now,
  };
  const path = `${world.folder}/maps/${data.id}.json`;
  const rev = await storage.writeDocument(path, data, null);
  announceWrite(path);
  return { path, rev, data, migrated: false, readOnly: false };
}

/** Move a map one step earlier or later among its place's maps (the first is the default). */
export async function moveMap(map: StoredWorldMap, siblings: StoredWorldMap[], by: -1 | 1): Promise<void> {
  const list = [...siblings].sort(byOrder);
  const i = list.findIndex((m) => m.path === map.path);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j]!, list[i]!];
  // Renumber 0, 1, 2…: only the maps whose number changes are saved.
  await Promise.all(list.map((m, order) => (m.data.order === order ? null : saveChanges(m, { order }))));
}

/** Trashing a map keeps its picture, so restoring the map brings it back whole. */
export function trashMap(map: StoredWorldMap): Promise<TrashItem> {
  return storage.trashDocument(map.path, map.rev);
}

/** A short id for a pin or a label, unique within its map. */
export const itemId = () => newId().slice(-10);

/**
 * Change a map's pins, labels or areas. `update` is applied to the latest saved list, so quick changes
 * (two pins dropped in a row, or a change in another window) all count.
 */
export async function updateMapItems<K extends "pins" | "labels" | "areas">(
  map: StoredWorldMap,
  field: K,
  update: (list: NonNullable<WorldMap[K]>) => NonNullable<WorldMap[K]>,
): Promise<void> {
  let target = map;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const next = update((target.data[field] ?? []) as NonNullable<WorldMap[K]>);
      const result = await saveChanges(target, { [field]: next } as Partial<WorldMap>);
      if (result.status === "deleted") throw new StorageError("not_found", "The map was deleted elsewhere.");
      if (result.status !== "conflict") return;
      target = result.latest as StoredWorldMap;
    }
    throw new StorageError("revision_conflict", "The map keeps changing; try again.");
  } catch (err) {
    // Callers don't wait for these saves: the map page shows what went wrong instead.
    const message = err instanceof Error ? err.message : String(err);
    for (const listener of saveFailures) listener(message);
  }
}

const saveFailures = new Set<(message: string) => void>();

/** A save of a map's pins, labels or areas that failed (refused, deleted, ...), until dismissed. */
export function useMapSaveFailure(): [string | null, () => void] {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    saveFailures.add(setMessage);
    return () => void saveFailures.delete(setMessage);
  }, []);
  return [message, () => setMessage(null)];
}

/** The pins, on any map, that stand for `id` (a place, an NPC, an encounter or a quest). */
export function pinsFor(maps: StoredWorldMap[], id: string): ({ map: StoredWorldMap; pinId: string } | { map: StoredWorldMap; areaId: string })[] {
  return maps.flatMap((map) => [
    ...(map.data.pins ?? []).filter((p) => p.link?.id === id).map((p) => ({ map, pinId: p.id })),
    // An area standing for it: a district, a faction's territory.
    ...(map.data.areas ?? []).filter((a) => a.link?.id === id).map((a) => ({ map, areaId: a.id })),
  ]);
}

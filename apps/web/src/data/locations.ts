import type { LocationDocument } from "@waystone/schema";
import { useMemo } from "react";
import { type StoredDocument, type TrashItem, storage } from "../storage";
import { type CollectionState, announceWrite, useCollection } from "./collection";
import { newId, nowTimestamp } from "./ids";
import type { StoredWorld } from "./worlds";

export type Location = LocationDocument & { [key: string]: unknown };
export type StoredLocation = StoredDocument<Location>;
export type LocationType = LocationDocument["type"];

export const LOCATION_TYPES: LocationType[] = ["region", "city", "town", "village", "district", "dungeon", "building", "landmark", "other"];

/** `worlds/<world>/entities/locations/<id>.json` (PLANNING.md Phase 1b). */
export const LOCATION_FILE = /^worlds\/[^/]+\/entities\/locations\/[^/]+\.json$/;

export function locationsDir(world: StoredWorld): string {
  return `${world.path.slice(0, world.path.lastIndexOf("/"))}/entities/locations`;
}

/** Every location in the library (or one world's), by name. */
export function useLocations(worldId?: string): CollectionState<Location> {
  const state = useCollection<Location>("worlds", LOCATION_FILE, "location");
  return useMemo(() => {
    if (state.status !== "ready") return state;
    const docs = state.docs
      .filter((l) => !worldId || l.data.worldId === worldId)
      .sort((a, b) => a.data.name.localeCompare(b.data.name, undefined, { sensitivity: "base" }));
    return { status: "ready", docs };
  }, [state, worldId]);
}

export interface LocationNode {
  location: StoredLocation;
  children: LocationNode[];
}

/**
 * Locations as a tree. A location whose parent is missing (deleted, or in another world) is a
 * root, and a parent loop (only possible by editing files by hand) is broken at its first step.
 */
export function locationTree(locations: StoredLocation[]): LocationNode[] {
  const byId = new Map(locations.map((l) => [l.data.id, l]));
  const children = new Map<string, StoredLocation[]>();
  const roots: StoredLocation[] = [];
  for (const l of locations) {
    const parent = l.data.parentId && byId.has(l.data.parentId) && !isAncestor(l.data.id, l.data.parentId, byId) ? l.data.parentId : undefined;
    if (parent) children.set(parent, [...(children.get(parent) ?? []), l]);
    else roots.push(l);
  }
  const build = (l: StoredLocation): LocationNode => ({ location: l, children: (children.get(l.data.id) ?? []).map(build) });
  return roots.map(build);
}

/**
 * The world and its places as choices for a select, each place indented under the one it's in
 * (an em space per level: a select collapses ordinary spaces). `exclude` leaves places out, with
 * everything inside them (a place can't move inside itself).
 */
export function placeOptions(locations: StoredLocation[], wholeWorld: string, exclude?: Set<string>): { value: string; label: string }[] {
  const out = [{ value: "", label: wholeWorld }];
  const walk = (nodes: LocationNode[], depth: number) => {
    for (const n of nodes) {
      if (exclude?.has(n.location.data.id)) continue;
      out.push({ value: n.location.data.id, label: `${"\u2003".repeat(depth)}${n.location.data.name}` });
      walk(n.children, depth + 1);
    }
  };
  walk(locationTree(locations), 0);
  return out;
}

/** Whether `id` is `of` or one of its ancestors. */
function isAncestor(id: string, of: string, byId: Map<string, StoredLocation>): boolean {
  const seen = new Set<string>();
  for (let cur: string | undefined = of; cur && !seen.has(cur); cur = byId.get(cur)?.data.parentId) {
    if (cur === id) return true;
    seen.add(cur);
  }
  return false;
}

/** The chain of places a location is in, outermost first. */
export function ancestors(location: StoredLocation, locations: StoredLocation[]): StoredLocation[] {
  const byId = new Map(locations.map((l) => [l.data.id, l]));
  const out: StoredLocation[] = [];
  const seen = new Set([location.data.id]);
  for (let cur = byId.get(location.data.parentId ?? ""); cur && !seen.has(cur.data.id); cur = byId.get(cur.data.parentId ?? "")) {
    out.unshift(cur);
    seen.add(cur.data.id);
  }
  return out;
}

/** Ids of a location and everything inside it (a location can't move into one of these). */
export function descendantIds(id: string, locations: StoredLocation[]): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const l of locations) {
      if (l.data.parentId && out.has(l.data.parentId) && !out.has(l.data.id)) {
        out.add(l.data.id);
        grew = true;
      }
    }
  }
  return out;
}

export async function createLocation(
  world: StoredWorld,
  fields: { name: string; type: LocationType; parentId?: string },
): Promise<StoredLocation> {
  const now = nowTimestamp();
  const data: Location = {
    kind: "location",
    schemaVersion: 1,
    id: newId(),
    worldId: world.data.id,
    name: fields.name,
    type: fields.type,
    ...(fields.parentId ? { parentId: fields.parentId } : {}),
    visibility: "dm",
    createdAt: now,
    updatedAt: now,
  };
  const path = `${locationsDir(world)}/${data.id}.json`;
  const rev = await storage.writeDocument(path, data, null);
  announceWrite(path);
  return { path, rev, data, migrated: false, readOnly: false };
}

export function trashLocation(location: StoredLocation): Promise<TrashItem> {
  return storage.trashDocument(location.path, location.rev);
}

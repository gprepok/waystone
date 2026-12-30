import type { FactionDocument, LoreDocument } from "@waystone/schema";
import { useMemo } from "react";
import { type StoredDocument, type TrashItem, storage } from "../storage";
import { type CollectionState, announceWrite, useCollection } from "./collection";
import { newId, nowTimestamp } from "./ids";
import type { StoredWorld } from "./worlds";

export type Faction = FactionDocument & { [key: string]: unknown };
export type StoredFaction = StoredDocument<Faction>;
export type Lore = LoreDocument & { [key: string]: unknown };
export type StoredLore = StoredDocument<Lore>;
export type LoreCategory = LoreDocument["category"];

export const LORE_CATEGORIES: LoreCategory[] = ["history", "religion", "legend", "culture", "magic", "geography", "other"];

/** `worlds/<world>/entities/factions/<id>.json` and `.../lore/<id>.json` (PLANNING.md Phase 1b). */
export const FACTION_FILE = /^worlds\/[^/]+\/entities\/factions\/[^/]+\.json$/;
export const LORE_FILE = /^worlds\/[^/]+\/entities\/lore\/[^/]+\.json$/;

const entitiesDir = (world: StoredWorld) => `${world.path.slice(0, world.path.lastIndexOf("/"))}/entities`;

function useWorldEntities<T extends { kind: string; worldId: string; name: string; schemaVersion: number }>(
  pattern: RegExp,
  kind: T["kind"],
  worldId?: string,
): CollectionState<T> {
  const state = useCollection<T>("worlds", pattern, kind);
  return useMemo(() => {
    if (state.status !== "ready") return state;
    const docs = state.docs
      .filter((d) => !worldId || d.data.worldId === worldId)
      .sort((a, b) => a.data.name.localeCompare(b.data.name, undefined, { sensitivity: "base" }));
    return { status: "ready", docs };
  }, [state, worldId]);
}

export const useFactions = (worldId?: string) => useWorldEntities<Faction>(FACTION_FILE, "faction", worldId);
export const useLore = (worldId?: string) => useWorldEntities<Lore>(LORE_FILE, "lore", worldId);

async function create<T extends { id: string }>(path: string, data: T): Promise<StoredDocument<T & { kind: string; schemaVersion: number }>> {
  const doc = data as T & { kind: string; schemaVersion: number };
  const rev = await storage.writeDocument(path, doc, null);
  announceWrite(path);
  return { path, rev, data: doc, migrated: false, readOnly: false };
}

export function createFaction(world: StoredWorld, fields: { name: string }): Promise<StoredFaction> {
  const now = nowTimestamp();
  const data: Faction = { kind: "faction", schemaVersion: 1, id: newId(), worldId: world.data.id, name: fields.name, visibility: "dm", createdAt: now, updatedAt: now };
  return create(`${entitiesDir(world)}/factions/${data.id}.json`, data) as Promise<StoredFaction>;
}

export function createLore(
  world: StoredWorld,
  fields: { name: string; category: LoreCategory; summary?: string; description?: string; visibility?: "dm" | "players" },
): Promise<StoredLore> {
  const now = nowTimestamp();
  const data: Lore = {
    kind: "lore", schemaVersion: 1, id: newId(), worldId: world.data.id, name: fields.name, category: fields.category,
    ...(fields.summary ? { summary: fields.summary } : {}),
    ...(fields.description ? { description: fields.description } : {}),
    visibility: fields.visibility ?? "dm", createdAt: now, updatedAt: now,
  }; // prettier-ignore
  return create(`${entitiesDir(world)}/lore/${data.id}.json`, data) as Promise<StoredLore>;
}

export function trashEntity(doc: StoredDocument): Promise<TrashItem> {
  return storage.trashDocument(doc.path, doc.rev);
}

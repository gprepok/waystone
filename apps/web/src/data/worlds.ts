import type { CampaignDocument, WorldDocument } from "@waystone/schema";
import { useMemo } from "react";
import { type StoredDocument, storage } from "../storage";
import { type CollectionState, announceWrite, useCollection } from "./collection";
import { newId, nowTimestamp } from "./ids";
import { CAMPAIGN_FILE, WORLDS_DIR, WORLD_FILE, campaignPath, worldPath } from "./paths";

export type World = WorldDocument & { [key: string]: unknown };
export type Campaign = CampaignDocument & { [key: string]: unknown };
export type StoredWorld = StoredDocument<World>;
export type StoredCampaign = StoredDocument<Campaign>;
export type CampaignStatus = CampaignDocument["status"];

export const CAMPAIGN_STATUSES: CampaignStatus[] = ["active", "planning", "paused", "completed"];

const byName = <T extends { data: { name: string } }>(a: T, b: T) =>
  a.data.name.localeCompare(b.data.name, undefined, { sensitivity: "base", numeric: true });

function sorted<T extends World | Campaign>(state: CollectionState<T>): CollectionState<T> {
  return state.status === "ready" ? { status: "ready", docs: [...state.docs].sort(byName) } : state;
}

export function useWorlds(): CollectionState<World> {
  const state = useCollection<World>(WORLDS_DIR, WORLD_FILE, "world");
  return useMemo(() => sorted(state), [state]);
}

export function useCampaigns(worldId?: string): CollectionState<Campaign> {
  const state = useCollection<Campaign>(WORLDS_DIR, CAMPAIGN_FILE, "campaign");
  return useMemo(() => {
    const all = sorted(state);
    if (all.status !== "ready" || !worldId) return all;
    return { status: "ready", docs: all.docs.filter((c) => c.data.worldId === worldId) };
  }, [state, worldId]);
}

export async function createWorld(fields: { name: string; summary?: string }): Promise<StoredWorld> {
  const now = nowTimestamp();
  const data: World = {
    kind: "world",
    schemaVersion: 1,
    id: newId(),
    name: fields.name,
    ...(fields.summary ? { summary: fields.summary } : {}),
    visibility: "dm",
    createdAt: now,
    updatedAt: now,
  };
  const path = worldPath(data.name, data.id);
  const rev = await storage.writeDocument(path, data, null);
  announceWrite(path);
  return { path, rev, data, migrated: false, readOnly: false };
}

export async function createCampaign(
  world: StoredWorld,
  fields: { name: string; status: CampaignStatus; summary?: string },
): Promise<StoredCampaign> {
  const now = nowTimestamp();
  const data: Campaign = {
    kind: "campaign",
    schemaVersion: 1,
    id: newId(),
    worldId: world.data.id,
    name: fields.name,
    // The only system and ruleset so far (PLANNING.md: D&D 2024 rules first).
    system: { id: "dnd5e", ruleset: "2024" },
    status: fields.status,
    ...(fields.summary ? { summary: fields.summary } : {}),
    visibility: "dm",
    createdAt: now,
    updatedAt: now,
  };
  const path = campaignPath(world.path, data.name, data.id);
  const rev = await storage.writeDocument(path, data, null);
  announceWrite(path);
  return { path, rev, data, migrated: false, readOnly: false };
}

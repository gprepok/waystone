import type { PlayerDocument } from "@waystone/schema";
import { useMemo } from "react";
import { type StoredDocument, type TrashItem, storage } from "../storage";
import { type CollectionState, announceWrite, useCollection } from "./collection";
import { newId, nowTimestamp } from "./ids";
import type { StoredCampaign } from "./worlds";

export type Player = PlayerDocument & { [key: string]: unknown };
export type StoredPlayer = StoredDocument<Player>;

/** `worlds/<world>/campaigns/<campaign>/players/` (PLANNING.md §6.2). */
export function playersDir(campaign: StoredCampaign): string {
  return `${campaign.path.slice(0, campaign.path.lastIndexOf("/"))}/players`;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The campaign's players: active ones first, then by name. */
export function usePlayers(campaign: StoredCampaign): CollectionState<Player> {
  const dir = playersDir(campaign);
  const pattern = useMemo(() => new RegExp(`^${escapeRegExp(dir)}/[^/]+\\.json$`), [dir]);
  const state = useCollection<Player>(dir, pattern, "player");
  return useMemo(() => {
    if (state.status !== "ready") return state;
    const docs = [...state.docs].sort(
      (a, b) =>
        Number(b.data.active) - Number(a.data.active) ||
        a.data.name.localeCompare(b.data.name, undefined, { sensitivity: "base" }),
    );
    return { status: "ready", docs };
  }, [state]);
}

export async function createPlayer(
  campaign: StoredCampaign,
  fields: { name: string; pronouns?: string },
): Promise<StoredPlayer> {
  const now = nowTimestamp();
  const data: Player = {
    kind: "player",
    schemaVersion: 1,
    id: newId(),
    name: fields.name,
    ...(fields.pronouns ? { pronouns: fields.pronouns } : {}),
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  const path = `${playersDir(campaign)}/${data.id}.json`;
  const rev = await storage.writeDocument(path, data, null);
  announceWrite(path);
  return { path, rev, data, migrated: false, readOnly: false };
}

/** Removing a player moves their file to the trash (restorable). */
export function trashPlayer(player: StoredPlayer): Promise<TrashItem> {
  return storage.trashDocument(player.path, player.rev);
}

import type { QuestDocument, QuestObjective, QuestReward } from "@waystone/schema";
import { useMemo } from "react";
import { type StoredDocument, type TrashItem, storage } from "../storage";
import { type CollectionState, announceWrite, useCollection } from "./collection";
import { newId, nowTimestamp } from "./ids";
import { saveChanges } from "./save";
import type { StoredCampaign } from "./worlds";

export type Quest = QuestDocument & { [key: string]: unknown };
export type StoredQuest = StoredDocument<Quest>;
export type QuestStatus = QuestDocument["status"];

/** Display order: what's in play first. */
export const QUEST_STATUSES: QuestStatus[] = ["active", "rumoured", "completed", "failed", "abandoned"];
export const COIN_UNITS = ["cp", "sp", "ep", "gp", "pp"] as const;

/** `worlds/<world>/campaigns/<campaign>/quests/<id>.json` (PLANNING.md Phase 1b). */
export const QUEST_FILE = /^worlds\/[^/]+\/campaigns\/[^/]+\/quests\/[^/]+\.json$/;

export function questsDir(campaign: StoredCampaign): string {
  return `${campaign.path.slice(0, campaign.path.lastIndexOf("/"))}/quests`;
}

/** Every quest in the library (or one campaign's), by name. */
export function useQuests(campaignId?: string): CollectionState<Quest> {
  const state = useCollection<Quest>("worlds", QUEST_FILE, "quest");
  return useMemo(() => {
    if (state.status !== "ready") return state;
    const docs = state.docs
      .filter((q) => !campaignId || q.data.campaignId === campaignId)
      .sort((a, b) => a.data.name.localeCompare(b.data.name, undefined, { sensitivity: "base" }));
    return { status: "ready", docs };
  }, [state, campaignId]);
}

/** A short id for an objective or reward, unique within its quest. */
export const itemId = () => newId().slice(-10);

export function newObjective(text: string): QuestObjective {
  return { id: itemId(), text, done: false, visibility: "players" };
}

/** New rewards start secret: players learn about the treasure when the DM decides. */
export function newReward(type: QuestReward["type"]): QuestReward {
  const base = { id: itemId(), visibility: "dm" as const };
  if (type === "item") return { ...base, type, item: "", quantity: 1 };
  if (type === "coins") return { ...base, type, amount: 100, unit: "gp" };
  if (type === "xp") return { ...base, type, amount: 100 };
  return { ...base, type: "other", text: "" };
}

export async function createQuest(campaign: StoredCampaign, fields: { name: string; status: QuestStatus; giverId?: string }): Promise<StoredQuest> {
  const now = nowTimestamp();
  const data: Quest = {
    kind: "quest",
    schemaVersion: 1,
    id: newId(),
    campaignId: campaign.data.id,
    name: fields.name,
    status: fields.status,
    ...(fields.giverId ? { giverId: fields.giverId } : {}),
    visibility: "dm",
    createdAt: now,
    updatedAt: now,
  };
  const path = `${questsDir(campaign)}/${data.id}.json`;
  const rev = await storage.writeDocument(path, data, null);
  announceWrite(path);
  return { path, rev, data, migrated: false, readOnly: false };
}

/**
 * Tick an objective off (or back on) during play. Applied by objective id on top of the latest
 * version, so ticking two objectives in two windows never conflicts.
 */
export async function setObjectiveDone(quest: StoredQuest, objectiveId: string, done: boolean): Promise<void> {
  const apply = (q: StoredQuest) => ({
    objectives: (q.data.objectives ?? []).map((o) => (o.id === objectiveId ? { ...o, done } : o)),
  });
  const result = await saveChanges(quest, apply(quest));
  if (result.status === "conflict") await saveChanges(result.latest as StoredQuest, apply(result.latest as StoredQuest));
}

export function trashQuest(quest: StoredQuest): Promise<TrashItem> {
  return storage.trashDocument(quest.path, quest.rev);
}

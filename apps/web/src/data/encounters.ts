import type { Dnd5eMonster, EncounterDocument, EncounterMonster, EncounterOutcome, QuestReward } from "@waystone/schema";
import { type Budget, type Difficulty, difficulty, partyBudget, xpFromChallenge } from "@waystone/system-dnd5e-2024";
import { useMemo } from "react";
import { type StoredDocument, type TrashItem, storage } from "../storage";
import type { Character } from "./characters";
import { type CollectionState, announceWrite, useCollection } from "./collection";
import { saveChanges } from "./save";
import { newId, nowTimestamp } from "./ids";
import type { Npc } from "./npcs";
import type { StoredCampaign } from "./worlds";

/**
 * A campaign's prepared encounters (PLANNING.md Phase 3.7). Their difficulty isn't stored: it is
 * worked out from the party's levels whenever it is shown, so it follows the party as it grows.
 */

export type Encounter = EncounterDocument & { [key: string]: unknown };
export type StoredEncounter = StoredDocument<Encounter>;

/** `worlds/<world>/campaigns/<campaign>/encounters/<id>.json`. */
export const ENCOUNTER_FILE = /^worlds\/[^/]+\/campaigns\/[^/]+\/encounters\/[^/]+\.json$/;

export function encountersDir(campaign: StoredCampaign): string {
  return `${campaign.path.slice(0, campaign.path.lastIndexOf("/"))}/encounters`;
}

export function useEncounters(campaignId?: string): CollectionState<Encounter> {
  const state = useCollection<Encounter>("worlds", ENCOUNTER_FILE, "encounter");
  return useMemo(() => {
    if (state.status !== "ready") return state;
    const docs = state.docs
      .filter((e) => !campaignId || e.data.campaignId === campaignId)
      .sort((a, b) => a.data.name.localeCompare(b.data.name, undefined, { sensitivity: "base" }));
    return { status: "ready", docs };
  }, [state, campaignId]);
}

export async function createEncounter(campaign: StoredCampaign, fields: { name: string; locationId?: string }): Promise<StoredEncounter> {
  const now = nowTimestamp();
  const data: Encounter = {
    kind: "encounter",
    schemaVersion: 1,
    id: newId(),
    campaignId: campaign.data.id,
    name: fields.name,
    status: "ready",
    ...(fields.locationId ? { locationId: fields.locationId } : {}),
    monsters: [],
    visibility: "dm", // a prepared fight is the DM's secret
    createdAt: now,
    updatedAt: now,
  };
  const path = `${encountersDir(campaign)}/${data.id}.json`;
  const rev = await storage.writeDocument(path, data, null);
  announceWrite(path);
  return { path, rev, data, migrated: false, readOnly: false };
}

/** An encounter with no fight (a trap, a chest, a bribe): resolved in play rather than fought. */
export const isFight = (e: Encounter) => (e.monsters?.length ?? 0) > 0;

/** The XP for resolving it (or on top of a won fight's creatures): its own, and any XP in its treasure. */
export const bonusXp = (e: Encounter) => (e.xp ?? 0) + (e.treasure ?? []).reduce((n, r) => n + (r.type === "xp" ? r.amount : 0), 0);

/** Mark an encounter done in play: how it ended, and in which session. */
export async function endEncounter(encounter: StoredEncounter, result: EncounterOutcome["result"], sessionId?: string): Promise<void> {
  const outcome: EncounterOutcome = { result, ...(sessionId ? { sessionId } : {}), at: nowTimestamp() };
  const changes = { status: "done", outcome } as Partial<Encounter>;
  const saved = await saveChanges(encounter, changes);
  if (saved.status === "conflict") await saveChanges(saved.latest as StoredEncounter, changes);
}

/** Loot found in play (Play's Found loot), saved as an encounter already found, to share out in wrap-up. */
export async function createFoundLoot(
  campaign: StoredCampaign,
  fields: { name: string; locationId?: string; treasure: QuestReward[]; xp?: number; sessionId?: string },
): Promise<StoredEncounter> {
  const now = nowTimestamp();
  const data: Encounter = {
    kind: "encounter",
    schemaVersion: 1,
    id: newId(),
    campaignId: campaign.data.id,
    name: fields.name,
    status: "done",
    ...(fields.locationId ? { locationId: fields.locationId } : {}),
    treasure: fields.treasure,
    ...(fields.xp ? { xp: fields.xp } : {}),
    found: true,
    outcome: { result: "found", ...(fields.sessionId ? { sessionId: fields.sessionId } : {}), at: now },
    visibility: "dm",
    createdAt: now,
    updatedAt: now,
  };
  const path = `${encountersDir(campaign)}/${data.id}.json`;
  const rev = await storage.writeDocument(path, data, null);
  announceWrite(path);
  return { path, rev, data, migrated: false, readOnly: false };
}

export function trashEncounter(encounter: StoredEncounter): Promise<TrashItem> {
  return storage.trashDocument(encounter.path, encounter.rev);
}

/** A short id for a group of monsters, unique within its encounter. */
export const groupId = () => newId().slice(-10);

/** What a group of monsters is, by name and XP each (an NPC's XP: its monster's, else its challenge line). */
export interface GroupInfo {
  name: string;
  xp?: number;
  /** The challenge rating, when known. */
  cr?: string;
}

export function groupInfo(group: EncounterMonster, monsters: Map<string, Dnd5eMonster>, npcs: Map<string, Npc>): GroupInfo {
  if (group.monster) {
    const m = monsters.get(group.monster);
    return { name: m?.name ?? group.monster.slice(group.monster.lastIndexOf(":") + 1), ...(m?.challenge.xp !== undefined ? { xp: m.challenge.xp } : {}), ...(m?.challenge.rating ? { cr: m.challenge.rating } : {}) };
  }
  const npc = npcs.get(group.npcId ?? "");
  const from = npc?.source ? monsters.get(npc.source) : undefined;
  const xp = from?.challenge.xp ?? xpFromChallenge(npc?.stats?.challenge);
  return { name: npc?.name ?? "?", ...(xp !== undefined ? { xp } : {}), ...(from?.challenge.rating ? { cr: from.challenge.rating } : {}) };
}

export interface EncounterRating {
  xp: number;
  /** Groups whose XP isn't known (an NPC without a challenge rating). */
  unknown: number;
  budget: Budget;
  difficulty: Difficulty;
}

/** The encounter's XP against the party's budget. */
export function rateEncounter(encounter: Encounter, monsters: Map<string, Dnd5eMonster>, npcs: Map<string, Npc>, party: Character[]): EncounterRating {
  let xp = 0;
  let unknown = 0;
  for (const group of encounter.monsters ?? []) {
    const info = groupInfo(group, monsters, npcs);
    if (info.xp === undefined) unknown++;
    else xp += info.xp * group.count;
  }
  const budget = partyBudget(party.map((c) => c.build.classes.reduce((n, cls) => n + cls.level, 0)));
  return { xp, unknown, budget, difficulty: difficulty(xp, budget) };
}

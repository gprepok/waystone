import type { CharacterDocument, Dnd5eCharacterBuild, Dnd5eClass } from "@waystone/schema";
import { ABILITIES, type Ability, abilityFromName } from "@waystone/system-dnd5e-2024";
import { useMemo } from "react";
import { type StoredDocument, type TrashItem, storage } from "../storage";
import { type CollectionState, announceWrite, useCollection } from "./collection";
import { newId, nowTimestamp } from "./ids";
import type { StoredCampaign } from "./worlds";

export type Character = CharacterDocument & { [key: string]: unknown };
export type StoredCharacter = StoredDocument<Character>;

/** `worlds/<world>/campaigns/<campaign>/characters/<id>.json` (PLANNING.md §6.2). */
export const CHARACTER_FILE = /^worlds\/[^/]+\/campaigns\/[^/]+\/characters\/[^/]+\.json$/;

export function charactersDir(campaign: StoredCampaign): string {
  return `${campaign.path.slice(0, campaign.path.lastIndexOf("/"))}/characters`;
}

/** Every character in the library (or one campaign's), by name. */
export function useCharacters(campaignId?: string): CollectionState<Character> {
  const state = useCollection<Character>("worlds", CHARACTER_FILE, "character");
  return useMemo(() => {
    if (state.status !== "ready") return state;
    const docs = state.docs
      .filter((c) => !campaignId || c.data.campaignId === campaignId)
      .sort((a, b) => a.data.name.localeCompare(b.data.name, undefined, { sensitivity: "base" }));
    return { status: "ready", docs };
  }, [state, campaignId]);
}

const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];

/**
 * A starting assignment of the Standard Array that suits the class: its primary ability first,
 * then Constitution and Dexterity. The builder lets the player change it.
 */
export function suggestedScores(cls: Dnd5eClass | undefined): Record<Ability, number> {
  const primary = (cls?.coreTraits.primaryAbility.abilities ?? []).map(abilityFromName).filter(Boolean) as Ability[];
  const order = [...new Set<Ability>([...primary.slice(0, 1), "con", "dex", ...primary.slice(1), "wis", "cha", "int", "str"])];
  const scores = {} as Record<Ability, number>;
  order.forEach((a, i) => {
    scores[a] = STANDARD_ARRAY[i] ?? 8;
  });
  for (const a of ABILITIES) scores[a] ??= 8;
  return scores;
}

export async function createCharacter(
  campaign: StoredCampaign,
  fields: { name: string; playerId?: string; cls: Dnd5eClass; speciesKey?: string },
): Promise<StoredCharacter> {
  const now = nowTimestamp();
  const build: Dnd5eCharacterBuild = {
    abilityScores: { method: "standard-array", base: suggestedScores(fields.cls) },
    ...(fields.speciesKey ? { species: { key: fields.speciesKey } } : {}),
    classes: [{ key: fields.cls.key, level: 1 }],
  };
  const data: Character = {
    kind: "character",
    schemaVersion: 1,
    id: newId(),
    campaignId: campaign.data.id,
    ...(fields.playerId ? { playerId: fields.playerId } : {}),
    name: fields.name,
    system: campaign.data.system,
    build,
    // A character belongs to a player, so players see it unless the DM hides it.
    visibility: "players",
    createdAt: now,
    updatedAt: now,
  };
  const path = `${charactersDir(campaign)}/${data.id}.json`;
  const rev = await storage.writeDocument(path, data, null);
  announceWrite(path);
  return { path, rev, data, migrated: false, readOnly: false };
}

export function trashCharacter(character: StoredCharacter): Promise<TrashItem> {
  return storage.trashDocument(character.path, character.rev);
}

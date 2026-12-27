import type { Dnd5eMonster, LightStatBlock, NpcDocument } from "@waystone/schema";
import { ABILITIES, abilityModifier } from "@waystone/system-dnd5e-2024";
import { useMemo } from "react";
import { type StoredDocument, type TrashItem, storage } from "../storage";
import { type CollectionState, announceWrite, useCollection } from "./collection";
import { newId, nowTimestamp } from "./ids";
import type { StoredWorld } from "./worlds";

export type Npc = NpcDocument & { [key: string]: unknown };
export type StoredNpc = StoredDocument<Npc>;
export type NpcCategory = NpcDocument["category"];
export type Attitude = NonNullable<NpcDocument["attitude"]>;
export type NpcStatus = NonNullable<NpcDocument["status"]>;

export const ATTITUDES: Attitude[] = ["friendly", "indifferent", "hostile"];
export const NPC_STATUSES: NpcStatus[] = ["alive", "dead", "missing", "unknown"];

/** `worlds/<world>/entities/npcs/<id>.json` (PLANNING.md §6.2). */
export const NPC_FILE = /^worlds\/[^/]+\/entities\/npcs\/[^/]+\.json$/;

export function npcsDir(world: StoredWorld): string {
  return `${world.path.slice(0, world.path.lastIndexOf("/"))}/entities/npcs`;
}

/** Every NPC and creature in the library (or one world's), by name. */
export function useNpcs(worldId?: string): CollectionState<Npc> {
  const state = useCollection<Npc>("worlds", NPC_FILE, "npc");
  return useMemo(() => {
    if (state.status !== "ready") return state;
    const docs = state.docs
      .filter((n) => !worldId || n.data.worldId === worldId)
      .sort((a, b) => a.data.name.localeCompare(b.data.name, undefined, { sensitivity: "base" }));
    return { status: "ready", docs };
  }, [state, worldId]);
}

const named = (entries: { name: string; description: string }[] | undefined) =>
  entries?.length ? entries.map((e) => `***${e.name}.*** ${e.description}`).join("\n\n") : undefined;

/** A compendium monster as an editable light stat block (texts as printed, ability scores). */
export function monsterToStats(m: Dnd5eMonster): LightStatBlock {
  const saves: NonNullable<LightStatBlock["saves"]> = {};
  for (const a of ABILITIES) {
    const ability = m.abilities[a];
    if (ability.save !== undefined && ability.save !== abilityModifier(ability.score)) saves[a] = ability.save;
  }
  const legendary = m.legendaryActions
    ? [m.legendaryActions.intro, named(m.legendaryActions.entries)].filter(Boolean).join("\n\n")
    : undefined;
  const stats: LightStatBlock = {
    creature: m.meta.text,
    armorClass: m.armorClass.text,
    initiative: m.initiative.text,
    hitPoints: m.hitPoints.text,
    speed: m.speed.text,
    abilities: Object.fromEntries(ABILITIES.map((a) => [a, m.abilities[a].score])) as LightStatBlock["abilities"],
    ...(Object.keys(saves).length ? { saves } : {}),
    skills: m.skills?.text,
    vulnerabilities: m.vulnerabilities,
    resistances: m.resistances,
    immunities: m.immunities,
    gear: m.gear,
    senses: m.senses.text,
    languages: m.languages,
    challenge: m.challenge.text,
    traits: named(m.traits),
    actions: named(m.actions),
    bonusActions: named(m.bonusActions),
    reactions: named(m.reactions),
    legendaryActions: legendary || undefined,
  };
  // Leave out what the monster doesn't have.
  return Object.fromEntries(Object.entries(stats).filter(([, v]) => v !== undefined && v !== "")) as LightStatBlock;
}

/** A blank stat block for a creature written from scratch (all scores 10). */
export const BLANK_STATS: LightStatBlock = {
  abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
};

export async function createNpc(
  world: StoredWorld,
  fields: { name: string; category: NpcCategory; monster?: Dnd5eMonster },
): Promise<StoredNpc> {
  const now = nowTimestamp();
  const data: Npc = {
    kind: "npc",
    schemaVersion: 1,
    id: newId(),
    worldId: world.data.id,
    name: fields.name,
    category: fields.category,
    ...(fields.monster ? { source: fields.monster.key, stats: monsterToStats(fields.monster), summary: fields.monster.name } : {}),
    ...(fields.category === "npc" ? { status: "alive" as const } : {}),
    visibility: "dm",
    createdAt: now,
    updatedAt: now,
  };
  const path = `${npcsDir(world)}/${data.id}.json`;
  const rev = await storage.writeDocument(path, data, null);
  announceWrite(path);
  return { path, rev, data, migrated: false, readOnly: false };
}

export function trashNpc(npc: StoredNpc): Promise<TrashItem> {
  return storage.trashDocument(npc.path, npc.rev);
}

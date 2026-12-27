import { type ReactNode, createContext, useContext, useMemo } from "react";
import { useCharacters } from "./characters";
import { useFactions, useLore } from "./factions";
import { useLocations } from "./locations";
import { useNpcs } from "./npcs";
import { useQuests } from "./quests";
import { useSessions } from "./sessions";
import { useCampaigns, useWorlds } from "./worlds";

/**
 * Everything in the open library that a page can link to or mention, loaded once for the whole
 * app (the command palette, @mentions and "Mentioned in" all use it).
 */

export type EntityKind = "world" | "campaign" | "location" | "npc" | "faction" | "lore" | "quest" | "session" | "character";

export interface Entity {
  kind: EntityKind;
  id: string;
  name: string;
  /** The document, for text searches (backlinks). */
  data: Record<string, unknown>;
}

export interface Entities {
  ready: boolean;
  all: Entity[];
  byId: Map<string, Entity>;
}

const EntitiesContext = createContext<Entities>({ ready: false, all: [], byId: new Map() });

export function EntitiesProvider({ children }: { children: ReactNode }) {
  const sources = [
    ["world", useWorlds()],
    ["campaign", useCampaigns()],
    ["location", useLocations()],
    ["npc", useNpcs()],
    ["faction", useFactions()],
    ["lore", useLore()],
    ["quest", useQuests()],
    ["session", useSessions()],
    ["character", useCharacters()],
  ] as const;
  const states = sources.map(([, s]) => s);
  const value = useMemo<Entities>(() => {
    const all: Entity[] = [];
    for (const [kind, state] of sources) {
      if (state.status !== "ready") continue;
      for (const doc of state.docs) {
        const data = doc.data as unknown as Record<string, unknown> & { id: string; name: string };
        all.push({ kind, id: data.id, name: data.name, data });
      }
    }
    return { ready: states.every((s) => s.status === "ready"), all, byId: new Map(all.map((e) => [e.id, e])) };
  }, states); // the collections are the inputs
  return <EntitiesContext.Provider value={value}>{children}</EntitiesContext.Provider>;
}

export const useEntities = () => useContext(EntitiesContext);

/** Router link props for an entity's page. */
export function entityLink(e: { kind: EntityKind; id: string }) {
  switch (e.kind) {
    case "world":
      return { to: "/worlds/$worldId", params: { worldId: e.id } } as const;
    case "campaign":
      return { to: "/campaigns/$campaignId", params: { campaignId: e.id } } as const;
    case "location":
      return { to: "/locations/$locationId", params: { locationId: e.id } } as const;
    case "npc":
      return { to: "/bestiary/$npcId", params: { npcId: e.id } } as const;
    case "faction":
      return { to: "/factions/$factionId", params: { factionId: e.id } } as const;
    case "lore":
      return { to: "/lore/$loreId", params: { loreId: e.id } } as const;
    case "quest":
      return { to: "/quests/$questId", params: { questId: e.id } } as const;
    case "session":
      return { to: "/sessions/$sessionId", params: { sessionId: e.id } } as const;
    case "character":
      return { to: "/characters/$characterId", params: { characterId: e.id } } as const;
  }
}

/** The text of a mention: `@[Captain Vex](npc:01AR…)`. */
export const mentionText = (e: { kind: EntityKind; id: string; name: string }) => `@[${e.name.replace(/[[\]\n]/g, " ")}](${e.kind}:${e.id})`;

/** Entities whose text mentions `id`, by kind then name. */
export function useBacklinks(id: string): Entity[] {
  const { all } = useEntities();
  return useMemo(() => {
    const needle = `:${id})`;
    return all
      .filter((e) => e.id !== id && JSON.stringify(e.data).includes(needle))
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  }, [all, id]);
}

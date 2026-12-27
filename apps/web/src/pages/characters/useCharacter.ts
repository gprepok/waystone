import { type Rules, createCalculator } from "@waystone/system-dnd5e-2024";
import { useMemo } from "react";
import { useRules } from "../../content/rules";
import { type StoredCharacter, useCharacters } from "../../data/characters";
import { type StoredCampaign, useCampaigns } from "../../data/worlds";
import type { StorageError } from "../../storage";

export type CharacterContext =
  | { status: "loading" }
  | { status: "error"; error: StorageError | Error }
  | { status: "missing" }
  | { status: "ready"; character: StoredCharacter; campaign?: StoredCampaign; rules: Rules; calculate: ReturnType<typeof createCalculator> };

/** A character with its campaign, the rules content and a memoised sheet calculator. */
export function useCharacter(characterId: string): CharacterContext {
  const characters = useCharacters();
  const campaigns = useCampaigns();
  const rules = useRules();
  const calculate = useMemo(() => (rules.status === "ready" ? createCalculator(rules.value) : null), [rules]);

  if (characters.status === "error") return { status: "error", error: characters.error };
  if (rules.status === "error") return { status: "error", error: rules.error };
  if (characters.status === "loading" || rules.status === "loading" || !calculate) return { status: "loading" };
  const character = characters.docs.find((c) => c.data.id === characterId);
  if (!character) return { status: "missing" };
  const campaign = campaigns.status === "ready" ? campaigns.docs.find((c) => c.data.id === character.data.campaignId) : undefined;
  return { status: "ready", character, ...(campaign ? { campaign } : {}), rules: rules.value, calculate };
}

import type { Dnd5eSpecies } from "@waystone/schema";
import { RULES_KINDS, type Rules, type RulesContent, makeRules } from "@waystone/system-dnd5e-2024";
import { useMemo } from "react";
import { useHomebrew } from "../data/homebrew";
import { type Loaded, loadKind, useLoaded } from "./api";

let content: Promise<RulesContent> | null = null;

/** The rules content the character engine needs, from every pack (loaded once per session). */
export function loadRulesContent(): Promise<RulesContent> {
  content ??= Promise.all(RULES_KINDS.map(async (kind) => [kind, [...(await loadKind(kind)).values()]] as const))
    .then((entries) => Object.fromEntries(entries) as RulesContent)
    .catch((err: unknown) => {
      content = null; // retry next time
      throw err;
    });
  return content;
}

/** The packs' rules plus the library's homebrew, rebuilt when the homebrew changes. */
export function useRules(): Loaded<Rules> {
  const loaded = useLoaded(loadRulesContent, []);
  const homebrew = useHomebrew();
  return useMemo(() => {
    if (loaded.status !== "ready") return loaded;
    const species = [...(loaded.value.species ?? []), ...homebrew.species.map((s) => s.data as Dnd5eSpecies)];
    return { status: "ready", value: makeRules({ ...loaded.value, species }) };
  }, [loaded, homebrew]);
}

/** Forget the loaded rules (tests). */
export function clearRulesCache(): void {
  content = null;
}

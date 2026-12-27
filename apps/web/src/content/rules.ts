import type { Dnd5eBackground, Dnd5eClass, Dnd5eFeat, Dnd5eItem, Dnd5eMagicItem, Dnd5eSpecies, Dnd5eSpell, Dnd5eSubclass } from "@waystone/schema";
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
    const own = <T>(list: T[] | undefined, extra: { data: unknown }[]) => [...(list ?? []), ...extra.map((e) => e.data as T)];
    return {
      status: "ready",
      value: makeRules({
        ...loaded.value,
        classes: own<Dnd5eClass>(loaded.value.classes, homebrew.classes),
        subclasses: own<Dnd5eSubclass>(loaded.value.subclasses, homebrew.subclasses),
        species: own<Dnd5eSpecies>(loaded.value.species, homebrew.species),
        backgrounds: own<Dnd5eBackground>(loaded.value.backgrounds, homebrew.backgrounds),
        feats: own<Dnd5eFeat>(loaded.value.feats, homebrew.feats),
        spells: own<Dnd5eSpell>(loaded.value.spells, homebrew.spells),
        equipment: own<Dnd5eItem>(loaded.value.equipment, homebrew.equipment),
        "magic-items": own<Dnd5eMagicItem>(loaded.value["magic-items"], homebrew["magic-items"]),
      }),
    };
  }, [loaded, homebrew]);
}

/** Forget the loaded rules (tests). */
export function clearRulesCache(): void {
  content = null;
}

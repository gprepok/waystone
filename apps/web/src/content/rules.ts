import { RULES_KINDS, type Rules, type RulesContent, makeRules } from "@waystone/system-dnd5e-2024";
import { loadKind, useLoaded } from "./api";

let rules: Promise<Rules> | null = null;

/** The rules content the character engine needs, from every pack (loaded once per session). */
export function loadRules(): Promise<Rules> {
  rules ??= Promise.all(RULES_KINDS.map(async (kind) => [kind, [...(await loadKind(kind)).values()]] as const))
    .then((entries) => makeRules(Object.fromEntries(entries) as RulesContent))
    .catch((err: unknown) => {
      rules = null; // retry next time
      throw err;
    });
  return rules;
}

export const useRules = () => useLoaded(loadRules, []);

/** Forget the loaded rules (tests). */
export function clearRulesCache(): void {
  rules = null;
}

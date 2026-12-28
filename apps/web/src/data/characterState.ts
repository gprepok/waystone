import type { CharacterState } from "@waystone/schema";
import type { StoredCharacter } from "./characters";
import { saveChanges } from "./save";

/**
 * A character's play state (HP, conditions, slots…) and the changes made to it, from the sheet or
 * the session dashboard alike.
 */

/** The 2024 conditions besides Exhaustion (which has levels). */
export const CONDITIONS = [
  "Blinded", "Charmed", "Deafened", "Frightened", "Grappled", "Incapacitated", "Invisible",
  "Paralyzed", "Petrified", "Poisoned", "Prone", "Restrained", "Stunned", "Unconscious",
]; // prettier-ignore

/** Drop empty entries, so a fresh character's state stays `{}`. */
export function cleanState(s: CharacterState): CharacterState {
  const out: CharacterState = { ...s };
  if (!out.conditions?.length) delete out.conditions;
  if (!out.exhaustion) delete out.exhaustion;
  if (!out.tempHitPoints) delete out.tempHitPoints;
  if (!out.heroicInspiration) delete out.heroicInspiration;
  if (!out.concentration) delete out.concentration;
  if (out.spellSlotsSpent && Object.keys(out.spellSlotsSpent).length === 0) delete out.spellSlotsSpent;
  return out;
}

/**
 * Change the character's play state. `update` is applied to the latest saved state: two quick
 * changes (or a change made on another device) both count.
 */
export async function updateState(character: StoredCharacter, update: (state: CharacterState) => CharacterState): Promise<void> {
  const result = await saveChanges(character, { state: cleanState(update(character.data.state ?? {})) });
  if (result.status === "conflict") {
    const latest = result.latest as StoredCharacter;
    await saveChanges(latest, { state: cleanState(update(latest.data.state ?? {})) });
  }
}

/** Damage takes temporary Hit Points first; healing stops at the maximum; temporary HP don't stack. */
export function changeHitPoints(s: CharacterState, max: number, kind: "damage" | "heal" | "temp", amount: number): CharacterState {
  const hp = Math.min(s.hitPoints ?? max, max);
  const tmp = s.tempHitPoints ?? 0;
  let next: CharacterState = { ...s };
  if (kind === "heal") next.hitPoints = Math.min(max, hp + amount);
  if (kind === "temp") next.tempHitPoints = Math.max(tmp, amount);
  if (kind === "damage") {
    const fromTemp = Math.min(tmp, amount);
    next = { ...next, tempHitPoints: tmp - fromTemp, hitPoints: Math.max(0, hp - (amount - fromTemp)) };
  }
  if (next.hitPoints === max) delete next.hitPoints;
  return next;
}

export function toggleCondition(s: CharacterState, name: string): CharacterState {
  const on = (s.conditions ?? []).includes(name);
  return { ...s, conditions: on ? (s.conditions ?? []).filter((x) => x !== name) : [...(s.conditions ?? []), name] };
}

/** Current HP, given the sheet's maximum (absent = full). */
export const currentHitPoints = (s: CharacterState | undefined, max: number) => Math.min(s?.hitPoints ?? max, max);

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
  if (out.deathSaves && !out.deathSaves.successes && !out.deathSaves.failures) delete out.deathSaves;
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
export function changeHitPoints(s: CharacterState, max: number, kind: "damage" | "heal" | "temp", amount: number, critical = false): CharacterState {
  const hp = Math.min(s.hitPoints ?? max, max);
  const tmp = s.tempHitPoints ?? 0;
  let next: CharacterState = { ...s };
  if (kind === "heal") next.hitPoints = Math.min(max, hp + amount);
  if (kind === "temp") next.tempHitPoints = Math.max(tmp, amount);
  if (kind === "damage") {
    const fromTemp = Math.min(tmp, amount);
    next = { ...next, tempHitPoints: tmp - fromTemp, hitPoints: Math.max(0, hp - (amount - fromTemp)) };
  }
  // Back above 0 HP: the death saves are reset. Damage at 0 HP is a failed one, a critical hit
  // two (2024); damage left over at 0 HP that is at least the HP maximum kills outright.
  const failures = (n: number) => ({ ...next.deathSaves, failures: Math.min(3, (next.deathSaves?.failures ?? 0) + n) });
  if (hp === 0 && kind === "heal" && amount > 0) delete next.deathSaves;
  if (kind === "damage" && amount > 0) {
    const leftOver = amount - Math.min(tmp, amount) - hp;
    if (leftOver >= max) next.deathSaves = failures(3);
    else if (hp === 0) next.deathSaves = failures(critical ? 2 : 1);
  }
  if (next.hitPoints === max) delete next.hitPoints;
  return next;
}

/**
 * A Death Saving Throw's result (2024): 10 or higher a success, lower a failure; a 1 counts as two
 * failures and a 20 brings the character back with 1 HP. Three successes: stable; three failures: dead.
 */
export function deathSave(s: CharacterState, result: "success" | "failure" | "natural1" | "natural20"): CharacterState {
  if (result === "natural20") {
    const { deathSaves: _, ...rest } = s;
    return { ...rest, hitPoints: Math.max(1, s.hitPoints ?? 1) };
  }
  const saves = s.deathSaves ?? {};
  return result === "success"
    ? { ...s, deathSaves: { ...saves, successes: Math.min(3, (saves.successes ?? 0) + 1) } }
    : { ...s, deathSaves: { ...saves, failures: Math.min(3, (saves.failures ?? 0) + (result === "natural1" ? 2 : 1)) } };
}

/** Where a character at 0 HP stands: still rolling, stable (three successes) or dead (three failures). */
export function dyingState(s: CharacterState | undefined): "rolling" | "stable" | "dead" {
  if ((s?.deathSaves?.failures ?? 0) >= 3) return "dead";
  if ((s?.deathSaves?.successes ?? 0) >= 3) return "stable";
  return "rolling";
}

export function toggleCondition(s: CharacterState, name: string): CharacterState {
  const on = (s.conditions ?? []).includes(name);
  return { ...s, conditions: on ? (s.conditions ?? []).filter((x) => x !== name) : [...(s.conditions ?? []), name] };
}

/** Current HP, given the sheet's maximum (absent = full). */
export const currentHitPoints = (s: CharacterState | undefined, max: number) => Math.min(s?.hitPoints ?? max, max);

/**
 * A Long Rest (2024): all Hit Points and spent Hit Point Dice back, spell slots back, one level of
 * Exhaustion less, temporary HP and concentration gone. Conditions and Heroic Inspiration stay.
 */
export function longRest(s: CharacterState): CharacterState {
  return {
    ...(s.conditions ? { conditions: s.conditions } : {}),
    ...(s.heroicInspiration ? { heroicInspiration: true } : {}),
    exhaustion: Math.max(0, (s.exhaustion ?? 0) - 1),
  };
}

/** A Short Rest: Pact Magic slots come back (Hit Point Dice are spent one by one, see `spendHitDie`). */
export function shortRest(s: CharacterState): CharacterState {
  if (!s.spellSlotsSpent?.pact) return s;
  const { pact: _spent, ...rest } = s.spellSlotsSpent;
  return { ...s, spellSlotsSpent: rest };
}

/** Hit Point Dice of each size not spent yet. */
export function hitDiceLeft(s: CharacterState | undefined, dice: { die: number; count: number }[]): { die: number; left: number }[] {
  return dice.map((d) => ({ die: d.die, left: Math.max(0, d.count - (s?.hitDiceSpent?.[String(d.die) as "6"] ?? 0)) }));
}

/** Spend one Hit Point Die that rolled `healed` (die + Constitution, at least 0). */
export function spendHitDie(s: CharacterState, die: number, healed: number, max: number): CharacterState {
  const key = String(die) as "6";
  const spent = { ...s.hitDiceSpent, [key]: (s.hitDiceSpent?.[key] ?? 0) + 1 };
  return changeHitPoints({ ...s, hitDiceSpent: spent }, max, "heal", Math.max(0, healed));
}

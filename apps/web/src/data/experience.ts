import type { XpEntry } from "@waystone/schema";
import { xpForLevel } from "@waystone/system-dnd5e-2024";
import type { Character, StoredCharacter } from "./characters";
import { saveChanges } from "./save";
import type { Campaign } from "./worlds";

/**
 * Experience points (in a campaign that advances by XP): each character's total and where it came
 * from. A character with no XP yet has the least for their level, so a campaign can switch from
 * milestones without touching its characters.
 */

export const advancesByXp = (campaign: Campaign | undefined) => campaign?.advancement === "xp";

/** The character's level: all their classes' levels. */
export const characterLevel = (c: Character) => c.build.classes.reduce((n, x) => n + x.level, 0) || 1;

export const xpOf = (c: Character) => c.xp ?? xpForLevel(characterLevel(c));

/**
 * Add XP to a character (a negative amount takes it away, never below 0), noting where it came
 * from. Applied to the latest saved character, so awards made at the same time all count.
 */
export async function addXp(character: StoredCharacter, entry: Omit<XpEntry, "at">, at = new Date().toISOString()): Promise<void> {
  const change = (c: Character) => ({ xp: Math.max(0, xpOf(c) + entry.amount), xpHistory: [...(c.xpHistory ?? []), { at, ...entry }] });
  await save(character, change);
}

/** Take back what a session's Wrap-up awarded the character. */
export async function undoSessionXp(character: StoredCharacter, sessionId: string): Promise<void> {
  await save(character, (c) => {
    const back = (c.xpHistory ?? []).filter((e) => e.sessionId === sessionId).reduce((n, e) => n + e.amount, 0);
    return { xp: Math.max(0, xpOf(c) - back), xpHistory: (c.xpHistory ?? []).filter((e) => e.sessionId !== sessionId) };
  });
}

async function save(character: StoredCharacter, change: (c: Character) => Pick<Character, "xp" | "xpHistory">) {
  let target = character;
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await saveChanges(target, change(target.data));
    if (result.status !== "conflict") return;
    target = result.latest as StoredCharacter;
  }
}

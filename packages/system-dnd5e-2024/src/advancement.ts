/**
 * Character Advancement by experience points (SRD 5.2.1, "Character Creation"): the XP a character
 * needs to reach each level, 1 to 20.
 */
export const XP_FOR_LEVEL: readonly number[] = [
  0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000,
  85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000,
]; // prettier-ignore

/** The XP needed to reach `level` (clamped to 1–20). */
export const xpForLevel = (level: number): number => XP_FOR_LEVEL[Math.min(20, Math.max(1, Math.floor(level))) - 1]!;

/** The level an XP total reaches. */
export const levelForXp = (xp: number): number => XP_FOR_LEVEL.filter((n) => xp >= n).length || 1;

export interface XpProgress {
  /** The XP of the character's level, and of the next (none at level 20). */
  from: number;
  to?: number;
  /** How far from `from` to `to`, 0–1 (1 at level 20). */
  fraction: number;
  /** The XP still needed for the next level (0 when ready). */
  left: number;
  /** Enough XP for the next level (or more): time to level up. */
  ready: boolean;
}

/** Where `xp` stands between a character's level and the next. */
export function xpProgress(xp: number, level: number): XpProgress {
  const from = xpForLevel(level);
  if (level >= 20) return { from, fraction: 1, left: 0, ready: false };
  const to = xpForLevel(level + 1);
  return { from, to, fraction: Math.min(1, Math.max(0, (xp - from) / (to - from))), left: Math.max(0, to - xp), ready: xp >= to };
}

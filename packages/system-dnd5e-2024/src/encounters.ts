/**
 * Encounter difficulty (2024 rules, PLANNING.md Phase 3.7): each character's level gives an XP
 * budget for a Low, Moderate or High difficulty encounter; the party's budget is the sum, and an
 * encounter's monsters' XP is compared with it.
 */

export type Difficulty = "trivial" | "low" | "moderate" | "high" | "beyond";

export interface Budget {
  low: number;
  moderate: number;
  high: number;
}

/** XP budget per character, by level (Dungeon Master's Guide 2024). */
export const XP_BUDGET: Record<number, Budget> = {
  1: { low: 50, moderate: 75, high: 100 },
  2: { low: 100, moderate: 150, high: 200 },
  3: { low: 150, moderate: 225, high: 400 },
  4: { low: 250, moderate: 375, high: 500 },
  5: { low: 500, moderate: 750, high: 1100 },
  6: { low: 600, moderate: 1000, high: 1400 },
  7: { low: 750, moderate: 1300, high: 1700 },
  8: { low: 1000, moderate: 1700, high: 2100 },
  9: { low: 1300, moderate: 2000, high: 2600 },
  10: { low: 1600, moderate: 2300, high: 3100 },
  11: { low: 1900, moderate: 2900, high: 4100 },
  12: { low: 2200, moderate: 3700, high: 4700 },
  13: { low: 2600, moderate: 4200, high: 5400 },
  14: { low: 2900, moderate: 4900, high: 6200 },
  15: { low: 3300, moderate: 5400, high: 7800 },
  16: { low: 3800, moderate: 6100, high: 9800 },
  17: { low: 4500, moderate: 7200, high: 11700 },
  18: { low: 5000, moderate: 8700, high: 14200 },
  19: { low: 5500, moderate: 10700, high: 17200 },
  20: { low: 6400, moderate: 13200, high: 22000 },
};

/** The party's budget: the sum of each character's. Levels outside 1–20 are clamped. */
export function partyBudget(levels: number[]): Budget {
  return levels.reduce<Budget>(
    (sum, level) => {
      const b = XP_BUDGET[Math.min(20, Math.max(1, Math.round(level)))]!;
      return { low: sum.low + b.low, moderate: sum.moderate + b.moderate, high: sum.high + b.high };
    },
    { low: 0, moderate: 0, high: 0 },
  );
}

/**
 * How hard an encounter worth `xp` is for the budget: "low" from the Low budget up to Moderate,
 * and so on; "trivial" below Low, "beyond" above High (the rules give no harder category).
 */
export function difficulty(xp: number, budget: Budget): Difficulty {
  if (budget.low <= 0) return "beyond";
  if (xp > budget.high) return "beyond";
  if (xp >= budget.moderate) return xp >= budget.high ? "high" : "moderate";
  if (xp >= budget.low) return "low";
  return "trivial";
}

/** The XP a printed challenge line gives: "2 (XP 450; PB +2)" -> 450, "1/4 (50 XP)" -> 50. */
export function xpFromChallenge(text: string | undefined): number | undefined {
  // Bounded: no printed XP is longer, and a long run of digits can't make the search slow.
  const m = /XP\s{0,3}([\d,]{1,12})|([\d,]{1,12})\s{0,3}XP/i.exec(text ?? "");
  const n = m ? Number((m[1] ?? m[2])!.replace(/,/g, "")) : Number.NaN;
  return Number.isFinite(n) ? n : undefined;
}

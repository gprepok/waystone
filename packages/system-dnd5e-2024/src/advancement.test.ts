import { describe, expect, it } from "vitest";
import { XP_FOR_LEVEL, levelForXp, xpForLevel, xpProgress } from "./advancement";

describe("advancement by XP", () => {
  it("follows the Character Advancement table", () => {
    expect(XP_FOR_LEVEL).toHaveLength(20);
    expect([xpForLevel(1), xpForLevel(2), xpForLevel(4), xpForLevel(20)]).toEqual([0, 300, 2700, 355000]);
    expect([levelForXp(0), levelForXp(299), levelForXp(300), levelForXp(2900), levelForXp(1e6)]).toEqual([1, 1, 2, 4, 20]);
  });

  it("measures the way to the next level", () => {
    expect(xpProgress(2450, 3)).toEqual({ from: 900, to: 2700, fraction: (2450 - 900) / 1800, left: 250, ready: false });
    expect(xpProgress(2900, 3)).toMatchObject({ fraction: 1, left: 0, ready: true });
    // Below the level's XP (levelled by milestone before): an empty bar.
    expect(xpProgress(100, 3)).toMatchObject({ fraction: 0, left: 2600 });
    expect(xpProgress(400000, 20)).toEqual({ from: 355000, fraction: 1, left: 0, ready: false });
  });
});

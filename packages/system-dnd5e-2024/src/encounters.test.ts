import { describe, expect, it } from "vitest";
import { difficulty, partyBudget, xpFromChallenge } from "./encounters";

describe("encounter difficulty (2024)", () => {
  it("adds up each character's budget", () => {
    expect(partyBudget([2, 2, 2])).toEqual({ low: 300, moderate: 450, high: 600 });
    expect(partyBudget([5, 4, 3])).toEqual({ low: 900, moderate: 1350, high: 2000 });
    expect(partyBudget([0, 25])).toEqual({ low: 6450, moderate: 13275, high: 22100 }); // clamped to 1 and 20
  });

  it("places an encounter's XP in the budget", () => {
    const budget = partyBudget([2, 2, 2]);
    expect(difficulty(200, budget)).toBe("trivial");
    expect(difficulty(400, budget)).toBe("low"); // 4 Sahuagin
    expect(difficulty(450, budget)).toBe("moderate");
    expect(difficulty(600, budget)).toBe("high");
    expect(difficulty(601, budget)).toBe("beyond");
    expect(difficulty(10, partyBudget([]))).toBe("beyond"); // no party: nothing to compare with
  });

  it("reads XP from a printed challenge line", () => {
    expect(xpFromChallenge("2 (XP 450; PB +2)")).toBe(450);
    expect(xpFromChallenge("21 (XP 33,000, or 41,000 in lair; PB +7)")).toBe(33000);
    expect(xpFromChallenge("1/4 (50 XP)")).toBe(50);
    expect(xpFromChallenge("CR 3")).toBeUndefined();
  });
});

describe("a challenge line crafted to be slow", () => {
  it("reads a long run of digits quickly", () => {
    const start = Date.now();
    expect(xpFromChallenge(`${"1".repeat(100_000)} no experience`)).toBeUndefined();
    expect(Date.now() - start).toBeLessThan(500);
  });
});

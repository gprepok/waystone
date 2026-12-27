import { describe, expect, it } from "vitest";
import { DiceError, cryptoDie, d20, damageDice, format, parse, roll } from "./dice";

/** Dice that come up as given, in order. */
const fixed = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

describe("dice", () => {
  it("parses and normalises expressions", () => {
    expect(format(parse("1d20+5"))).toBe("1d20 + 5");
    expect(format(parse(" 2D6 + 1d4 - 1 "))).toBe("2d6 + 1d4 - 1");
    expect(format(parse("d%"))).toBe("1d100");
    expect(format(parse("4d6kh3"))).toBe("4d6kh3");
    expect(format(parse("4d6k3"))).toBe("4d6kh3");
    expect(format(parse("-1 + d8"))).toBe("-1 + 1d8");
  });

  it("refuses what isn't dice, with a reason", () => {
    for (const bad of ["", "abc", "2d", "d1", "1000d6", "3d6kh4", "1d20 ++ 2"]) expect(() => parse(bad), bad).toThrow(DiceError);
  });

  it("adds dice and modifiers", () => {
    expect(roll("2d6 + 3", fixed(4, 5))).toEqual({
      expression: "2d6 + 3",
      total: 12,
      dice: [
        { sides: 6, value: 4, kept: true },
        { sides: 6, value: 5, kept: true },
      ],
      modifier: 3,
    });
    expect(roll("1d8 - 1d4 - 2", fixed(6, 3)).total).toBe(1);
  });

  it("keeps the highest or lowest dice", () => {
    expect(roll("4d6kh3", fixed(2, 6, 1, 5)).total).toBe(13);
    expect(roll("4d6kh3", fixed(2, 6, 1, 5)).dice.map((d) => d.kept)).toEqual([true, true, false, true]);
    expect(roll("2d20kl1 + 4", fixed(17, 3))).toMatchObject({ total: 7, dice: [{ value: 17, kept: false }, { value: 3, kept: true }] });
    // Ties keep the earlier die.
    expect(roll("2d20kh1", fixed(9, 9)).dice.map((d) => d.kept)).toEqual([true, false]);
  });

  it("spots a natural 20 or 1 on a single d20", () => {
    expect(roll("1d20 + 5", fixed(20)).natural).toBe(20);
    expect(roll("2d20kh1", fixed(1, 20)).natural).toBe(20); // Advantage: the kept die
    expect(roll("2d20kl1", fixed(1, 20)).natural).toBe(1);
    expect(roll("1d20", fixed(12)).natural).toBeUndefined();
    expect(roll("2d20", fixed(20, 20)).natural).toBeUndefined(); // two d20s summed aren't a d20 test
  });

  it("writes d20 tests and reads damage dice", () => {
    expect(d20(5)).toBe("1d20 + 5");
    expect(d20(-1, "advantage")).toBe("2d20kh1 - 1");
    expect(d20(0, "disadvantage")).toBe("2d20kl1");
    expect(damageDice("1d8 + 3 Slashing")).toBe("1d8 + 3");
    expect(damageDice("2d6 Fire")).toBe("2d6");
    expect(damageDice("1d10 + 3 + 1d6 Radiant")).toBe("1d10 + 3 + 1d6");
    expect(damageDice("Special")).toBeUndefined();
  });

  it("rolls fair dice", () => {
    const counts = Array(7).fill(0);
    for (let i = 0; i < 6000; i++) counts[cryptoDie(6)]++;
    expect(counts[0]).toBe(0);
    for (let face = 1; face <= 6; face++) expect(counts[face]).toBeGreaterThan(800); // ~1000 each
  });
});

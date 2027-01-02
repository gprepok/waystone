import { describe, expect, it } from "vitest";
import { addCoins, canPay, carriedBy, carriers, coinsText, giveCoins, giveItem, putIn, splitCoins, takeFromBuild, takeOut } from "./stash";

const weights = new Map([["srd-5.2:item:spear", 3], ["srd-5.2:item:rope", 5]]);
const weightOf = (k: string) => weights.get(k);

describe("the party stash's sums", () => {
  it("adds, takes and counts coins", () => {
    expect(addCoins({ gp: 10, sp: 5 }, { gp: 2, cp: 7 })).toEqual({ cp: 7, sp: 5, gp: 12 });
    expect(addCoins({ gp: 10 }, { gp: 10 }, -1)).toEqual({});
    expect(canPay({ gp: 10 }, { gp: 11 })).toBe(false);
    expect(coinsText({ cp: 40, sp: 125, gp: 312, pp: 2 })).toBe("2 pp, 312 gp, 125 sp, 40 cp");
    expect(splitCoins({ gp: 100, sp: 5 }, 3)).toEqual([{ gp: 34, sp: 2 }, { gp: 33, sp: 2 }, { gp: 33, sp: 1 }]);
  });

  it("counts up what's already there, and takes some or all out", () => {
    let stash = putIn({}, [{ item: "srd-5.2:item:spear", quantity: 2 }], { gp: 5 });
    stash = putIn(stash, [{ item: "srd-5.2:item:spear", quantity: 1 }, { item: "srd-5.2:item:spear", quantity: 1, carriedBy: "T" }]);
    expect(stash.items!.map((x) => [x.quantity, x.carriedBy])).toEqual([[3, undefined], [1, "T"]]);
    expect(stash.coins).toEqual({ gp: 5 });
    const id = stash.items![0]!.id;
    expect(takeOut(stash, id, 2).items![0]!.quantity).toBe(1);
    expect(takeOut(stash, id, 3).items).toHaveLength(1);
  });

  it("weighs what each carries: characters and named carriers", () => {
    const stash = { items: [
      { id: "a", item: "srd-5.2:item:spear", quantity: 2, carriedBy: "T" },
      { id: "b", name: "Rubies", quantity: 4, weight: 0.25, carriedBy: "T" },
      { id: "c", item: "srd-5.2:item:rope", quantity: 2, carrier: "the cart" },
      { id: "d", item: "srd-5.2:item:rope", quantity: 1 },
    ] }; // prettier-ignore
    expect(carriedBy(stash, "T", weightOf)).toBe(7);
    expect(carriedBy(stash, "M", weightOf)).toBe(0);
    expect(carriers(stash, weightOf)).toEqual([{ character: "T", weight: 7 }, { carrier: "the cart", weight: 10 }]);
  });

  it("gives items and coins to a character, and takes them back", () => {
    const build = { classes: [], equipment: [{ name: "GP", quantity: 5 }, { item: "srd-5.2:magic-item:ring-of-protection", quantity: 1, attuned: true }] } as never;
    const coins = giveCoins(build, { gp: 10, sp: 3 });
    expect(coins.equipment).toEqual([{ name: "GP", quantity: 15 }, { item: "srd-5.2:magic-item:ring-of-protection", quantity: 1, attuned: true }, { name: "SP", quantity: 3 }]);
    // Attuned, in place of the ring.
    const cloak = giveItem(build, { item: "srd-5.2:magic-item:cloak-of-protection" }, 1, true, 1);
    expect(cloak.equipment).toEqual([{ name: "GP", quantity: 5 }, { item: "srd-5.2:magic-item:ring-of-protection", quantity: 1 }, { item: "srd-5.2:magic-item:cloak-of-protection", quantity: 1, attuned: true }]);
    expect(giveItem(build, { name: "Rubies" }, 4).equipment?.[2]).toEqual({ name: "Rubies", quantity: 4 });
    expect(takeFromBuild(build, 0, 2).equipment?.[0]).toEqual({ name: "GP", quantity: 3 });
    expect(takeFromBuild(build, 1, 1).equipment).toHaveLength(1);
  });
});

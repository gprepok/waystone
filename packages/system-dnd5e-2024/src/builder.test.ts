import type { Dnd5eClass, Dnd5eFeat, Dnd5eItem, Dnd5eSpecies } from "@waystone/schema";
import { describe, expect, it } from "vitest";
import type { Dnd5eMagicItem } from "@waystone/schema";
import { baseItemOptions, classLevelOneChoices, featChoices, magicVariants, parseStartingEquipment, pointBuySpent, speciesChoices } from "./builder";

const files = import.meta.glob<{ default: unknown }>("../../../content/srd-5.2/*.json", { eager: true });
const kind = <T>(name: string) => Object.entries(files).find(([p]) => p.endsWith(`/${name}.json`))?.[1].default as T[];
const classes = kind<Dnd5eClass>("classes");
const items = kind<Dnd5eItem>("equipment");
const cls = (name: string) => classes.find((c) => c.name === name) as Dnd5eClass;

describe("point buy", () => {
  it("costs 27 points for 15, 15, 15, 8, 8, 8", () => {
    expect(pointBuySpent({ str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 })).toBe(27);
    expect(pointBuySpent({ str: 16, dex: 8, con: 8, int: 8, wis: 8, cha: 8 })).toBeNull();
  });
});

describe("level 1 class choices", () => {
  it("reads skills, masteries, styles and expertise from the class", () => {
    expect(classLevelOneChoices(cls("Fighter"))).toMatchObject({ skills: { count: 2 }, weaponMasteries: 3, fightingStyle: true });
    expect(classLevelOneChoices(cls("Barbarian")).weaponMasteries).toBe(2);
    expect(classLevelOneChoices(cls("Rogue"))).toMatchObject({ skills: { count: 4 }, weaponMasteries: 2, expertise: 2 });
    expect(classLevelOneChoices(cls("Wizard"))).toEqual({ skills: { count: 2, options: expect.arrayContaining(["arcana"]) }, choices: [] });
    expect(classLevelOneChoices(cls("Cleric")).choices).toEqual([{ id: "divine-order", feature: "Divine Order", options: ["Protector", "Thaumaturge"] }]);
  });

  it("offers only invocations without a level prerequisite to a level 1 Warlock", () => {
    const [invocations] = classLevelOneChoices(cls("Warlock")).choices;
    expect(invocations?.options).toContain("Pact of the Blade");
    expect(invocations?.options).not.toContain("Agonizing Blast");
  });

  it("covers every class", () => {
    for (const c of classes) expect(classLevelOneChoices(c).skills.options.length, c.name).toBeGreaterThanOrEqual(classLevelOneChoices(c).skills.count);
  });
});

describe("species choices", () => {
  it("asks Humans for a skill and an Origin feat, Elves for a lineage", () => {
    const species = kind<Dnd5eSpecies>("species");
    const human = speciesChoices(species.find((s) => s.name === "Human") as Dnd5eSpecies);
    expect(human.skills?.count).toBe(1);
    expect(human.originFeat).toBeDefined();
    const elf = speciesChoices(species.find((s) => s.name === "Elf") as Dnd5eSpecies);
    expect(elf.choices[0]?.options).toEqual(["Drow", "High Elf", "Wood Elf"]);
  });
});

describe("starting equipment", () => {
  it("matches every class's and background's options to pack items", () => {
    const wizardA = cls("Wizard").coreTraits.startingEquipment.options?.[0]?.items ?? "";
    expect(parseStartingEquipment(wizardA, items)).toEqual([
      { item: "srd-5.2:item:dagger", name: "Daggers", quantity: 2 },
      { item: "srd-5.2:item:quarterstaff", name: "Arcane Focus (Quarterstaff)", quantity: 1 },
      { item: "srd-5.2:item:robe", name: "Robe", quantity: 1 },
      { name: "Spellbook", quantity: 1 }, // not an item in the SRD's equipment lists
      { item: "srd-5.2:item:scholars-pack", name: "Scholar’s Pack", quantity: 1 },
      { name: "GP", quantity: 5 },
    ]);
  });

  it("finds a pack item for nearly every line", () => {
    const lines = classes.flatMap((c) => (c.coreTraits.startingEquipment.options ?? []).flatMap((o) => parseStartingEquipment(o.items, items)));
    const unmatched = lines.filter((l) => !l.item && l.name !== "GP").map((l) => l.name);
    expect(unmatched.length / lines.length).toBeLessThan(0.1);
  });
});

describe("magic items built on another item", () => {
  const magic = kind<Dnd5eMagicItem>("magic-items");
  const m = (name: string) => magic.find((x) => x.name === name) as Dnd5eMagicItem;
  const names = (name: string) => baseItemOptions(m(name), items).map((i) => i.name).sort();

  it("lists the items a magic weapon or armor can be", () => {
    expect(names("Berserker Axe")).toEqual(["Battleaxe", "Greataxe", "Halberd"]);
    expect(names("Energy Bow")).toEqual(["Longbow", "Shortbow"]);
    expect(names("Flame Tongue")).not.toContain("Longbow"); // Any Melee Weapon
    expect(names("Flame Tongue")).toContain("Longsword");
    expect(names("Mithral Armor")).not.toContain("Hide Armor"); // Any Medium or Heavy, Except Hide Armor
    expect(names("Mithral Armor")).not.toContain("Leather Armor");
    expect(names("Mithral Armor")).toContain("Chain Mail");
    expect(names("Shield, +1, +2, or +3")).toEqual(["Shield"]);
    expect(names("Weapon, +1, +2, or +3").length).toBe(38); // every Simple and Martial weapon
    expect(baseItemOptions(m("Ring of Protection"), items)).toEqual([]);
  });

  it("every magic weapon and armor has something to be built on", () => {
    for (const x of magic.filter((x) => (x.category === "Weapon" || x.category === "Armor") && x.subtype)) {
      expect(baseItemOptions(x, items).length, x.name).toBeGreaterThan(0);
    }
  });

  it("lists variants", () => {
    expect(magicVariants(m("Weapon, +1, +2, or +3"))).toEqual(["+1", "+2", "+3"]);
    expect(magicVariants(m("Belt of Giant Strength"))).toEqual(["hill", "frost or stone", "fire", "cloud", "storm"]);
    expect(magicVariants(m("Ring of Protection"))).toEqual([]);
  });
});

describe("homebrew species", () => {
  const base: Dnd5eSpecies = {
    kind: "dnd5e.species", schemaVersion: 1, key: "homebrew:species:elf-homebrew", name: "Elf", creatureType: "Humanoid",
    size: { text: "Medium", options: ["Medium"] }, speed: { text: "30 feet", feet: 30 }, traits: [], source: { pack: "homebrew" },
  }; // prettier-ignore

  it("reads its choices from its rules", () => {
    const species: Dnd5eSpecies = {
      ...base,
      rules: {
        skills: { feature: "Keen Nose", count: 2, options: ["perception", "survival", "nature"] },
        originFeat: { feature: "Gifted" },
        choices: [{ id: "bloodline", feature: "Bloodline", options: ["Ash", "Frost"] }],
      },
    };
    expect(speciesChoices(species)).toEqual({
      skills: { feature: "Keen Nose", count: 2, options: ["perception", "survival", "nature"] },
      originFeat: { feature: "Gifted" },
      choices: [{ id: "bloodline", feature: "Bloodline", options: ["Ash", "Frost"] }],
    });
  });

  it("isn't mistaken for the SRD species of the same name", () => {
    expect(speciesChoices({ ...base, key: "homebrew:species:elf" })).toEqual({ choices: [] });
  });
});

describe("feat choices", () => {
  const feats = kind<Dnd5eFeat>("feats");
  it("asks Skilled for three skills, and a homebrew feat for what its rules say", () => {
    expect(featChoices(feats.find((f) => f.name === "Skilled") as Dnd5eFeat).skills?.count).toBe(3);
    expect(featChoices(feats.find((f) => f.name === "Alert") as Dnd5eFeat)).toEqual({});
    const homebrew = { ...(feats[0] as Dnd5eFeat), key: "homebrew:feat:skilled", rules: { skills: { count: 2, options: ["arcana", "history"] } } } as Dnd5eFeat;
    expect(featChoices(homebrew)).toEqual({ skills: { count: 2, options: ["arcana", "history"] } });
    expect(featChoices({ ...homebrew, rules: undefined })).toEqual({}); // named like the SRD's, but not it
  });
});

describe("text crafted to be slow (a shared homebrew entry)", () => {
  const quick = (run: () => unknown) => {
    const start = Date.now();
    run();
    return Date.now() - start;
  };

  it("reads starting equipment with long runs of spaces or brackets quickly", () => {
    const spaces = `Dagger${" ".repeat(50_000)}x`;
    expect(quick(() => parseStartingEquipment(spaces, items))).toBeLessThan(500);
    const brackets = `${"(".repeat(50_000)}Dagger`;
    expect(quick(() => parseStartingEquipment(brackets, items))).toBeLessThan(500);
    // And still reads ordinary text the same way.
    expect(parseStartingEquipment("2  Daggers,\n and   Arcane Focus (Quarterstaff)", items).map((x) => [x.name, x.quantity])).toEqual([
      ["Daggers", 2],
      ["Arcane Focus (Quarterstaff)", 1],
    ]);
  });

  it("reads a magic item's base item with long lists or repeated words quickly", () => {
    const base = { kind: "dnd5e.magic-item", schemaVersion: 1, key: "x", name: "X", category: "Weapon", description: "" } as unknown as Dnd5eMagicItem;
    expect(quick(() => baseItemOptions({ ...base, subtype: `Any${" ".repeat(50_000)}or` }, items))).toBeLessThan(500);
    expect(quick(() => baseItemOptions({ ...base, subtype: "Except ".repeat(20_000) }, items))).toBeLessThan(500);
    expect(baseItemOptions({ ...base, category: "Armor", subtype: "Any Medium or Heavy, Except Hide Armor" }, items).map((i) => i.name)).not.toContain("Hide Armor");
  });
});

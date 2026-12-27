import type { Dnd5eCharacterBuild } from "@waystone/schema";
import { describe, expect, it } from "vitest";
import { deriveSheet } from "./derive";
import { applyLevelUp, levelUpPlan } from "./levelup";
import { type RulesContent, makeRules } from "./rules";

const files = import.meta.glob<{ default: unknown }>("../../../content/srd-5.2/*.json", { eager: true });
const kind = (name: string) => Object.entries(files).find(([p]) => p.endsWith(`/${name}.json`))?.[1].default;
const rules = makeRules(Object.fromEntries(["classes", "subclasses", "species", "backgrounds", "feats", "equipment", "magic-items", "spells", "tables"].map((k) => [k, kind(k)])) as RulesContent);
const K = (type: string, slug: string) => `srd-5.2:${type}:${slug}`;

const build = (cls: string, level: number, base: Partial<Record<"str" | "dex" | "con" | "int" | "wis" | "cha", number>> = {}): Dnd5eCharacterBuild => ({
  abilityScores: { method: "manual", base: { str: 10, dex: 10, con: 14, int: 10, wis: 10, cha: 10, ...base } },
  classes: [{ key: K("class", cls), level }],
});

describe("levelUpPlan", () => {
  it("offers a subclass at level 3", () => {
    const plan = levelUpPlan(build("barbarian", 2), rules, K("class", "barbarian"));
    expect(plan).toMatchObject({ classLevel: 3, totalLevel: 3, subclass: true, abilityScoreImprovement: false, hitDie: 12, fixedHitPoints: 7 });
    expect(plan.subclassOptions.map((s) => s.name)).toEqual(["Path of the Berserker"]);
    expect(plan.features.map((f) => f.name)).toContain("Primal Knowledge");
  });

  it("offers an Ability Score Improvement (or a General feat) where the table says", () => {
    const fighter6 = levelUpPlan(build("fighter", 5), rules, K("class", "fighter"));
    expect(fighter6.abilityScoreImprovement).toBe(true); // Fighters get one at 6 too
    expect(fighter6.generalFeats.map((f) => f.name)).toEqual(expect.arrayContaining(["Ability Score Improvement", "Grappler"]));
    expect(levelUpPlan(build("wizard", 5), rules, K("class", "wizard")).abilityScoreImprovement).toBe(false);
    expect(levelUpPlan(build("rogue", 18), rules, K("class", "rogue")).epicBoon).toBe(true);
  });

  it("counts what a level adds: Expertise, invocations, Metamagic, spellbook", () => {
    expect(levelUpPlan(build("rogue", 5), rules, K("class", "rogue")).expertise).toBe(2);
    const warlock2 = levelUpPlan(build("warlock", 1), rules, K("class", "warlock"));
    expect(warlock2.invocations).toBe(2); // 1 -> 3
    expect(warlock2.invocationOptions).toContain("Agonizing Blast"); // Level 2+ prerequisite met
    expect(warlock2.invocationOptions).not.toContain("Thirsting Blade"); // Level 5+
    expect(levelUpPlan(build("sorcerer", 1), rules, K("class", "sorcerer")).metamagic).toBe(2);
    expect(levelUpPlan(build("paladin", 1), rules, K("class", "paladin")).fightingStyle).toBe(true);
  });

  it("checks multiclassing prerequisites and the new class's level 1 choices", () => {
    const fighter = build("fighter", 3, { str: 15 });
    const intoWizard = levelUpPlan(fighter, rules, K("class", "wizard"));
    expect(intoWizard).toMatchObject({ isNewClass: true, classLevel: 1, totalLevel: 4 });
    expect(intoWizard.prerequisites.missing.map((m) => m.text)).toEqual(["Intelligence"]);
    const clever = levelUpPlan(build("fighter", 3, { str: 15, int: 13 }), rules, K("class", "wizard"));
    expect(clever.prerequisites.met).toBe(true);
    // Monk needs Dexterity AND Wisdom.
    expect(levelUpPlan(build("fighter", 3, { str: 15, dex: 13 }), rules, K("class", "monk")).prerequisites.met).toBe(false);
    const intoRogue = levelUpPlan(build("fighter", 3, { str: 15, dex: 13 }), rules, K("class", "rogue"));
    expect(intoRogue).toMatchObject({ expertise: 2, weaponMasteries: 2, multiclassSkills: { count: 1 } });
    const intoCleric = levelUpPlan(build("fighter", 3, { str: 15, wis: 13 }), rules, K("class", "cleric"));
    expect(intoCleric.classChoices.map((c) => c.id)).toEqual(["divine-order"]);
  });
});

describe("applyLevelUp", () => {
  it("raises the level with the fixed Hit Points, or records a roll", () => {
    const b = build("fighter", 1);
    const fixed = applyLevelUp(b, K("class", "fighter"), { fixed: 6 });
    expect(fixed.classes).toEqual([{ key: K("class", "fighter"), level: 2 }]);
    expect(deriveSheet(fixed, rules).hitPoints.total).toBe(10 + 6 + 2 * 2);
    const rolled = applyLevelUp(b, K("class", "fighter"), { rolled: 9, fixed: 6 });
    expect(rolled.classes[0]).toMatchObject({ level: 2, hitPointRolls: [9] });
    expect(deriveSheet(rolled, rules).hitPoints.total).toBe(10 + 9 + 2 * 2);
    // Once rolled, later fixed levels are recorded too, keeping rolls in level order.
    expect(applyLevelUp(rolled, K("class", "fighter"), { fixed: 6 }).classes[0]?.hitPointRolls).toEqual([9, 6]);
  });

  it("adds a new class at level 1", () => {
    const b = applyLevelUp(build("fighter", 3, { str: 15, int: 13 }), K("class", "wizard"), { fixed: 4 });
    expect(b.classes.map((c) => [c.key, c.level])).toEqual([[K("class", "fighter"), 3], [K("class", "wizard"), 1]]);
    expect(deriveSheet(b, rules).level).toBe(4);
  });
});

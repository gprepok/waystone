import type { Dnd5eCharacterBuild, Dnd5eClass, Dnd5eSubclass } from "@waystone/schema";
import { RULES_KINDS, type RulesContent, deriveSheet, levelUpPlan, makeRules } from "@waystone/system-dnd5e-2024";
import { describe, expect, it } from "vitest";
import { srdEntries } from "../../test/srdPack";
import { type ClassDraft, blankClassDraft, classDraft, classFields } from "./classParts";

const srd = srdEntries("classes") as unknown as Dnd5eClass[];
const skeleton = (slug: string) => ({ kind: "dnd5e.class", schemaVersion: 1, key: `homebrew:class:${slug}`, subclasses: [], source: { pack: "homebrew" } }) as unknown as Dnd5eClass;
const make = (slug: string, d: ClassDraft) => ({ ...skeleton(slug), ...classFields(d, skeleton(slug), srd) }) as Dnd5eClass;
const rulesWith = (classes: Dnd5eClass[], subclasses: Dnd5eSubclass[] = []) => {
  const content = Object.fromEntries(RULES_KINDS.map((k) => [k, srdEntries(k)])) as unknown as RulesContent;
  return makeRules({ ...content, classes: [...(content.classes ?? []), ...classes], subclasses: [...(content.subclasses ?? []), ...subclasses] });
};

const runeweaver = make("runeweaver", {
  ...blankClassDraft("Runeweaver"),
  primary: ["Intelligence"],
  hitDie: 6,
  saves: ["Intelligence", "Wisdom"],
  skillOptions: ["Arcana", "History", "Investigation"],
  castingFrom: "Wizard",
  castingAbility: "int",
  spellbook: true,
  features: [{ level: 1, name: "Rune Sight", description: "You can read any rune." }],
  extra: [{ name: "Runes", values: Array.from({ length: 20 }, (_, i) => String(2 + Math.floor(i / 4))) }],
});
const build = (key: string, level: number): Dnd5eCharacterBuild => ({
  abilityScores: { method: "manual", base: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 } },
  classes: [{ key, level, skills: ["arcana", "history"] }] as Dnd5eCharacterBuild["classes"],
});

describe("homebrew classes", () => {
  it("builds a level table like the SRD's", () => {
    const rows = runeweaver.featuresTable.rows;
    expect(runeweaver.featuresTable.columns.slice(0, 4).map((c) => c.name)).toEqual(["Level", "Proficiency Bonus", "Class Features", "Runes"]);
    expect(rows[0]!.slice(0, 4)).toEqual(["1", "+2", "Spellcasting, Rune Sight", "2"]);
    expect(rows[2]![2]).toBe("Runeweaver Subclass");
    expect(rows[3]![2]).toBe("Ability Score Improvement");
    expect(rows[5]![2]).toBe("Subclass feature");
    expect(rows[18]![2]).toBe("Epic Boon");
    expect(rows[16]!.slice(0, 2)).toEqual(["17", "+6"]);
    // The Wizard's spell columns, copied.
    expect(rows[4]!.slice(-11)).toEqual(srd.find((c) => c.name === "Wizard")!.featuresTable.rows[4]!.slice(-11));
    expect(runeweaver.coreTraits.hitPointDie.text).toBe("D6 per Runeweaver level");
    expect(runeweaver.features.find((f) => f.name === "Ability Score Improvement")?.description).toContain("again at Runeweaver levels 8, 12, and 16");
  });

  it("works on the sheet: spellcasting, the spellbook, resources and Hit Points", () => {
    const rules = rulesWith([runeweaver]);
    const s = deriveSheet(build(runeweaver.key, 5), rules);
    expect(s.spellSlots.slice(0, 3)).toEqual([4, 3, 2]);
    expect(s.spellcasting[0]).toMatchObject({ ability: "int", cantrips: 4, spellbook: 14 });
    expect(s.spellcasting[0]?.saveDc.total).toBe(8 + 3 + 3);
    expect(s.resources).toContainEqual({ class: runeweaver.key, name: "Runes", value: "3" });
    expect(s.hitPoints.total).toBe(6 + 4 * 4 + 2 * 5);
    expect(s.abilities.int.save.total).toBe(3 + 3); // proficient: Int +3, PB +3
    expect(s.abilities.str.save.total).toBe(-1);
  });

  it("levels up into its subclass, Ability Score Improvements and Epic Boon", () => {
    const keeper: Dnd5eSubclass = {
      kind: "dnd5e.subclass", schemaVersion: 1, key: "homebrew:subclass:rune-keeper", name: "Rune Keeper", class: runeweaver.key,
      tagline: "Guard the old words", features: [{ level: 3, name: "Keeper's Ward", description: "You ward a rune." }], source: { pack: "homebrew" },
    }; // prettier-ignore
    const rules = rulesWith([runeweaver], [keeper]);
    expect(levelUpPlan(build(runeweaver.key, 2), rules, runeweaver.key)).toMatchObject({ subclass: true, subclassOptions: [{ name: "Rune Keeper" }] });
    expect(levelUpPlan(build(runeweaver.key, 3), rules, runeweaver.key).abilityScoreImprovement).toBe(true);
    expect(levelUpPlan(build(runeweaver.key, 18), rules, runeweaver.key).epicBoon).toBe(true);
    const withKeeper = { ...build(runeweaver.key, 3), classes: [{ key: runeweaver.key, level: 3, subclass: keeper.key, skills: ["arcana", "history"] }] } as Dnd5eCharacterBuild;
    expect(deriveSheet(withKeeper, rules).features.map((f) => f.name)).toContain("Keeper's Ward");
  });

  it("gives Pact Magic and Unarmored Defense from its rules", () => {
    const hexer = make("hexer", { ...blankClassDraft("Hexer"), castingFrom: "Warlock", castingAbility: "cha", unarmoredAbility: "cha", unarmoredShield: false });
    expect(hexer.features.map((f) => f.name)).toContain("Pact Magic");
    const s = deriveSheet(build(hexer.key, 3), rulesWith([hexer]));
    expect(s.pactMagic).toEqual({ slots: 2, slotLevel: 2 });
    expect(s.armorClass.total).toBe(10 + 2 + 0); // Dex 2, Cha 0
  });

  it("reads back what it writes", () => {
    const again = classFields(classDraft(runeweaver), runeweaver, srd);
    expect({ ...runeweaver, ...again }).toEqual(runeweaver);
  });
});

import type { Dnd5eBackground, Dnd5eCharacterBuild, Dnd5eFeat, Dnd5eMagicItem, Dnd5eSpecies } from "@waystone/schema";
import { describe, expect, it } from "vitest";
import { createCalculator, deriveSheet, proficiencyBonus } from "./derive";
import { type RulesContent, makeRules } from "./rules";

// The real SRD 5.2.1 pack.
const files = import.meta.glob<{ default: unknown }>("../../../content/srd-5.2/*.json", { eager: true });
const kind = (name: string) => Object.entries(files).find(([p]) => p.endsWith(`/${name}.json`))?.[1].default;
const rules = makeRules(
  Object.fromEntries(
    ["classes", "subclasses", "species", "backgrounds", "feats", "equipment", "magic-items", "spells", "tables"].map((k) => [k, kind(k)]),
  ) as RulesContent,
);

const K = (type: string, slug: string) => `srd-5.2:${type}:${slug}`;
const item = (slug: string, equipped = true) => ({ item: K("item", slug), quantity: 1, equipped });
const sheet = (build: Dnd5eCharacterBuild) => deriveSheet(build, rules);

/** Hand-worked examples: every expected number below was calculated from the SRD rules by hand. */
const fighter: Dnd5eCharacterBuild = {
  abilityScores: { method: "standard-array", base: { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 } },
  species: { key: K("species", "human"), size: "Medium", skills: ["perception"] },
  background: { key: K("background", "soldier"), abilityIncreases: { str: 2, con: 1 } },
  classes: [{ key: K("class", "fighter"), level: 1, skills: ["history", "survival"], weaponMasteries: [K("item", "longsword")] }],
  feats: [
    { key: K("feat", "savage-attacker"), source: "background" },
    { key: K("feat", "alert"), source: "species" }, // Human Versatile
    { key: K("feat", "defense"), source: "class", class: K("class", "fighter"), level: 1 },
  ],
  equipment: [item("chain-mail"), item("shield"), item("longsword"), item("shortbow")],
};

describe("level 1 Human Fighter (Soldier)", () => {
  const s = sheet(fighter);

  it("has the right scores, saves and skills", () => {
    expect(s.issues).toEqual([]);
    expect(s.level).toBe(1);
    expect(s.proficiencyBonus).toBe(2);
    expect(Object.fromEntries(Object.entries(s.abilities).map(([a, l]) => [a, l.score.total]))).toEqual({
      str: 17, dex: 13, con: 15, int: 8, wis: 12, cha: 10,
    }); // prettier-ignore
    expect(Object.fromEntries(Object.entries(s.abilities).map(([a, l]) => [a, l.save.total]))).toEqual({
      str: 5, dex: 1, con: 4, int: -1, wis: 1, cha: 0,
    }); // prettier-ignore
    const bonus = (k: keyof typeof s.skills) => s.skills[k].bonus.total;
    expect([bonus("athletics"), bonus("intimidation"), bonus("perception"), bonus("history"), bonus("survival")]).toEqual([5, 2, 3, 1, 3]);
    expect(bonus("stealth")).toBe(1);
    expect(s.passivePerception.total).toBe(13);
  });

  it("adds Alert to Initiative and Defense to an armored AC", () => {
    expect(s.initiative.total).toBe(3);
    expect(s.armorClass.total).toBe(19); // Chain Mail 16 + Shield 2 + Defense 1
    expect(s.armorClass.parts.map((p) => p.source)).toEqual([
      { type: "item", key: K("item", "chain-mail") },
      { type: "item", key: K("item", "shield") },
      { type: "feat", key: K("feat", "defense") },
    ]);
  });

  it("starts with maximum Hit Points", () => {
    expect(s.hitPoints.total).toBe(12); // d10 + Con 2
    expect(s.hitDice).toEqual([{ die: 10, count: 1 }]);
    expect(s.speed.total).toBe(30);
    expect(s.size).toBe("Medium");
  });

  it("lists weapon attacks with mastery only where chosen", () => {
    const [longsword, shortbow, unarmed] = s.attacks;
    expect(longsword).toMatchObject({ name: "Longsword", toHit: { total: 5 }, damage: "1d8 + 3 Slashing", versatileDamage: "1d10 + 3 Slashing", mastery: "Sap" });
    expect(shortbow).toMatchObject({ kind: "ranged", ability: "dex", toHit: { total: 3 }, damage: "1d6 + 1 Piercing" });
    expect(shortbow?.mastery).toBeUndefined();
    expect(unarmed).toMatchObject({ name: "Unarmed Strike", toHit: { total: 5 }, damage: "4 Bludgeoning" });
    expect(s.spellcasting).toEqual([]);
    expect(s.proficiencies.armor).toEqual(["Light armor", "Medium armor", "Heavy armor", "Shields"]);
  });

  it("lists level 1 features only", () => {
    const names = s.features.filter((f) => f.source.type === "class").map((f) => f.name);
    expect(names).toEqual(expect.arrayContaining(["Fighting Style", "Second Wind", "Weapon Mastery"]));
    expect(names).not.toContain("Action Surge");
  });
});

describe("level 5 Elf Wizard (Sage)", () => {
  const s = sheet({
    abilityScores: { method: "standard-array", base: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 } },
    species: { key: K("species", "elf"), skills: ["perception"], choices: { "elven-lineage": "high-elf" } },
    background: { key: K("background", "sage"), abilityIncreases: { int: 2, con: 1 } },
    classes: [{ key: K("class", "wizard"), level: 5, skills: ["investigation", "medicine"] }],
    feats: [
      { key: K("feat", "magic-initiate"), source: "background" },
      { key: K("feat", "ability-score-improvement"), source: "class", class: K("class", "wizard"), level: 4, abilityIncreases: { int: 2 } },
    ],
    equipment: [item("quarterstaff")],
  });

  it("calculates the numbers of a spellcaster", () => {
    expect(s.issues).toEqual([]);
    expect(s.proficiencyBonus).toBe(3);
    expect(s.abilities.int.score.total).toBe(19);
    expect([s.abilities.int.save.total, s.abilities.wis.save.total, s.abilities.str.save.total]).toEqual([7, 4, -1]);
    expect([s.skills.arcana, s.skills.history, s.skills.investigation, s.skills.medicine, s.skills.perception].map((l) => l.bonus.total)).toEqual([7, 7, 7, 4, 4]);
    expect(s.passivePerception.total).toBe(14);
    expect(s.hitPoints.total).toBe(32); // 6 + 4 × 4 fixed, + Con 2 × 5
    expect(s.armorClass.total).toBe(12);
    expect(s.spellcasting).toEqual([
      expect.objectContaining({ class: K("class", "wizard"), ability: "int", saveDc: expect.objectContaining({ total: 15 }), attack: expect.objectContaining({ total: 7 }), cantrips: 4, preparedSpells: 9 }),
    ]);
    expect(s.spellSlots).toEqual([4, 3, 2, 0, 0, 0, 0, 0, 0]);
    expect(s.attacks[0]).toMatchObject({ name: "Quarterstaff", toHit: { total: 2 }, damage: "1d6 − 1 Bludgeoning" });
  });
});

describe("level 3 Dwarf Barbarian with rolled Hit Points", () => {
  const build: Dnd5eCharacterBuild = {
    abilityScores: { method: "standard-array", base: { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 } },
    species: { key: K("species", "dwarf") },
    background: { key: K("background", "soldier"), abilityIncreases: { str: 2, con: 1 } },
    classes: [{ key: K("class", "barbarian"), level: 3, skills: ["perception", "survival"], hitPointRolls: [5, 12] }],
    equipment: [item("greataxe"), item("shield")],
  };
  const s = sheet(build);

  it("uses rolls, Constitution and Dwarven Toughness", () => {
    expect(s.issues).toEqual([]);
    expect(s.hitPoints.total).toBe(38); // 12 + 5 + 12, + Con 2 × 3, + Dwarven Toughness 3
    expect(s.hitPoints.parts.map((p) => [p.source.type, p.amount])).toEqual([["class", 29], ["ability", 6], ["species", 3]]);
  });

  it("uses Unarmored Defense with a Shield", () => {
    expect(s.armorClass.total).toBe(15); // 10 + Dex 1 + Con 2 + Shield 2
    const withArmor = sheet({ ...build, equipment: [item("scale-mail")] });
    expect(withArmor.armorClass.total).toBe(15); // Scale Mail 14 + Dex 1 (max 2)
  });
});

describe("level 1 Human Monk (Criminal)", () => {
  const build: Dnd5eCharacterBuild = {
    abilityScores: { method: "standard-array", base: { str: 12, dex: 15, con: 13, int: 10, wis: 14, cha: 8 } },
    species: { key: K("species", "human"), size: "Small", skills: ["perception"] },
    background: { key: K("background", "criminal"), abilityIncreases: { dex: 2, con: 1 } },
    classes: [{ key: K("class", "monk"), level: 1, skills: ["acrobatics", "insight"] }],
    feats: [{ key: K("feat", "alert"), source: "background" }],
    equipment: [item("shortsword")],
  };

  it("adds Wisdom to an unarmored AC and is trained with Light martial weapons", () => {
    const s = sheet(build);
    expect(s.issues).toEqual([]);
    expect(s.armorClass.total).toBe(15); // 10 + Dex 3 + Wis 2
    expect(s.initiative.total).toBe(5); // Dex 3 + Alert 2
    expect(s.attacks[0]).toMatchObject({ name: "Shortsword", ability: "dex", proficient: true, toHit: { total: 5 }, damage: "1d6 + 3 Piercing" });
    expect(s.size).toBe("Small");
  });

  it("loses Unarmored Defense with a Shield, and flags the missing training", () => {
    const s = sheet({ ...build, equipment: [item("shield")] });
    expect(s.armorClass.total).toBe(15); // 10 + Dex 3 + Shield 2
    expect(s.issues).toEqual([{ code: "untrained-armor", path: "/equipment/0", params: { item: K("item", "shield") } }]);
  });
});

describe("multiclassing", () => {
  const base = { str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 16 };

  it("combines spell slots on the Multiclass Spellcaster table", () => {
    const s = sheet({
      abilityScores: { method: "manual", base },
      classes: [
        { key: K("class", "paladin"), level: 2, skills: ["athletics", "persuasion"] },
        { key: K("class", "sorcerer"), level: 3 },
      ],
    });
    // Paladin 2 counts as 1 (half, rounded up) + Sorcerer 3 = caster level 4.
    expect(s.spellSlots).toEqual([4, 3, 0, 0, 0, 0, 0, 0, 0]);
    expect(s.spellcasting.map((c) => [c.class, c.saveDc.total])).toEqual([[K("class", "paladin"), 14], [K("class", "sorcerer"), 14]]);
    expect([s.abilities.wis.saveProficient, s.abilities.cha.saveProficient, s.abilities.con.saveProficient]).toEqual([true, true, false]);
  });

  it("keeps Pact Magic separate", () => {
    const s = sheet({ abilityScores: { method: "manual", base }, classes: [{ key: K("class", "warlock"), level: 3, skills: ["arcana", "deception"] }] });
    expect(s.pactMagic).toEqual({ slots: 2, slotLevel: 2 });
    expect(s.spellSlots.every((n) => n === 0)).toBe(true);
  });

  it("gives maximum Hit Points only for the very first level", () => {
    const s = sheet({
      abilityScores: { method: "manual", base },
      classes: [
        { key: K("class", "fighter"), level: 1, skills: ["athletics", "history"] },
        { key: K("class", "wizard"), level: 1 },
      ],
    });
    expect(s.hitPoints.total).toBe(10 + 4 + 2 * 2);
    expect(s.hitDice).toEqual([{ die: 10, count: 1 }, { die: 6, count: 1 }]);
    expect(s.issues).toEqual([]);
  });
});

describe("rule checks", () => {
  it("flags broken choices and unknown content", () => {
    const s = sheet({
      ...fighter,
      background: { key: K("background", "soldier"), abilityIncreases: { int: 2, str: 1 } },
      classes: [{ key: K("class", "fighter"), level: 1, skills: ["arcana"] }],
      equipment: [{ item: K("item", "vorpal-spoon"), quantity: 1, equipped: true }],
    });
    expect(s.issues.map((i) => i.code).sort()).toEqual(
      ["background-increases", "class-skill-count", "class-skill-not-offered", "unknown-content"].sort(),
    );
  });
});

describe("every class at every level", () => {
  const scores = { str: 13, dex: 13, con: 13, int: 13, wis: 13, cha: 13 };

  it.each([...rules.classes.values()].map((c) => [c.name, c] as const))("%s 1–20 matches its class table", (_name, cls) => {
    for (let level = 1; level <= 20; level++) {
      const s = sheet({ abilityScores: { method: "manual", base: scores }, classes: [{ key: cls.key, level }] });
      expect(s.proficiencyBonus).toBe(proficiencyBonus(level));
      const row = cls.featuresTable.rows.find((r) => Number(r[0]) === level);
      expect(row?.[1]).toBe(`+${s.proficiencyBonus}`); // the table's own Proficiency Bonus column
      cls.featuresTable.columns.forEach((c, i) => {
        if (c.group === "Spell Slots per Spell Level") {
          const expected = Number.parseInt(row?.[i] ?? "", 10) || 0;
          expect(s.spellSlots[Number(c.name) - 1], `${cls.name} ${level} slot ${c.name}`).toBe(expected);
        }
      });
      expect(s.hitPoints.total).toBe(cls.coreTraits.hitPointDie.die + (level - 1) * (cls.coreTraits.hitPointDie.die / 2 + 1) + level);
    }
  });
});

describe("createCalculator", () => {
  it("returns the same sheet for the same build object", () => {
    const calc = createCalculator(rules);
    expect(calc(fighter)).toBe(calc(fighter));
    expect(calc({ ...fighter })).not.toBe(calc(fighter));
  });

  it("is fast enough to run on every edit", () => {
    const start = Date.now();
    for (let i = 0; i < 200; i++) deriveSheet(fighter, rules);
    expect((Date.now() - start) / 200).toBeLessThan(16); // one frame (PLANNING.md §8.2)
  });
});

describe("level 1 orders", () => {
  it("trains a Protector Cleric in Heavy armor and Martial weapons", () => {
    const base = { str: 14, dex: 10, con: 14, int: 10, wis: 15, cha: 12 };
    const s = sheet({
      abilityScores: { method: "manual", base },
      classes: [{ key: K("class", "cleric"), level: 1, skills: ["insight", "religion"], choices: { "divine-order": "Protector" } }],
      equipment: [item("chain-mail"), item("longsword")],
    });
    expect(s.issues).toEqual([]);
    expect(s.proficiencies.armor).toContain("Heavy armor");
    expect(s.attacks[0]?.proficient).toBe(true);
  });
});

describe("class features that change numbers", () => {
  const scores = (o: Partial<Record<"str" | "dex" | "con" | "int" | "wis" | "cha", number>>) => ({
    method: "manual" as const,
    base: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, ...o },
  });

  it("shows class resources from the class table", () => {
    const s = sheet({ abilityScores: scores({}), classes: [{ key: K("class", "barbarian"), level: 3 }] });
    expect(s.resources.map((r) => [r.name, r.value])).toEqual([["Rages", "3"], ["Rage Damage", "+2"], ["Weapon Mastery", "2"]]);
    const rogue = sheet({ abilityScores: scores({}), classes: [{ key: K("class", "rogue"), level: 5 }] });
    expect(rogue.resources.find((r) => r.name === "Sneak Attack")?.value).toBe("3d6");
  });

  it("Martial Arts: Dexterity and the Martial Arts die for Unarmed Strikes and Monk weapons", () => {
    const build: Dnd5eCharacterBuild = {
      abilityScores: scores({ str: 12, dex: 16 }),
      classes: [{ key: K("class", "monk"), level: 1 }],
      equipment: [item("quarterstaff"), item("dagger")],
    };
    const s = sheet(build);
    const byName = Object.fromEntries(s.attacks.map((a) => [a.name, a]));
    // Unarmed: Dex 3 + PB 2 to hit; 1d6 Martial Arts die + Dex 3.
    expect(byName["Unarmed Strike"]).toMatchObject({ ability: "dex", toHit: { total: 5 }, damage: "1d6 + 3 Bludgeoning" });
    // Quarterstaff is a Monk weapon: Dex, and its own 1d6 (the die is no better).
    expect(byName.Quarterstaff).toMatchObject({ ability: "dex", toHit: { total: 5 }, damage: "1d6 + 3 Bludgeoning" });
    // Dagger (1d4): the Martial Arts die is better.
    expect(byName.Dagger).toMatchObject({ damage: "1d6 + 3 Piercing" });
    expect(s.speed.total).toBe(30); // Unarmored Movement starts at level 2

    const level2 = sheet({ ...build, classes: [{ key: K("class", "monk"), level: 2 }] });
    expect(level2.speed.total).toBe(40);
    // Armor turns both off.
    const armored = sheet({ ...build, classes: [{ key: K("class", "monk"), level: 2 }], equipment: [item("leather-armor")] });
    expect(armored.speed.total).toBe(30);
    expect(armored.attacks.find((a) => a.name === "Unarmed Strike")).toMatchObject({ ability: "str", damage: "2 Bludgeoning" });
  });

  it("Jack of All Trades adds half the Proficiency Bonus to skills the Bard lacks", () => {
    const build = (level: number): Dnd5eCharacterBuild => ({
      abilityScores: scores({ cha: 16 }),
      classes: [{ key: K("class", "bard"), level, skills: ["performance", "persuasion", "deception"] }],
    });
    const s = sheet(build(2));
    expect(s.skills.athletics.bonus.total).toBe(1); // Str 0 + half of PB 2
    expect(s.skills.persuasion.bonus.total).toBe(5); // Cha 3 + PB 2 (no half on top)
    expect(s.initiative.total).toBe(0); // Initiative isn't a skill check
    expect(sheet(build(1)).skills.athletics.bonus.total).toBe(0); // the feature comes at level 2
    expect(sheet(build(5)).skills.athletics.bonus.total).toBe(1); // PB 3 -> 1
  });

  it("Thaumaturge: an extra cantrip and Wisdom on Arcana and Religion", () => {
    const s = sheet({
      abilityScores: scores({ int: 8, wis: 16 }),
      classes: [{ key: K("class", "cleric"), level: 1, skills: ["insight", "religion"], choices: { "divine-order": "Thaumaturge" } }],
    });
    expect(s.spellcasting[0]?.cantrips).toBe(4); // 3 + 1
    expect(s.skills.arcana.bonus.total).toBe(2); // Int −1 + Wis 3
    expect(s.skills.religion.bonus.total).toBe(4); // Int −1 + PB 2 + Wis 3
    expect(s.skills.nature.bonus.total).toBe(-1);
    // Minimum +1 even with a low Wisdom.
    const druid = sheet({
      abilityScores: scores({ wis: 8 }),
      classes: [{ key: K("class", "druid"), level: 1, skills: ["insight", "survival"], choices: { "primal-order": "Magician" } }],
    });
    expect(druid.skills.nature.bonus.total).toBe(1);
    expect(druid.spellcasting[0]?.cantrips).toBe(3); // 2 + 1
  });

  it("Draconic Resilience: +1 HP per Sorcerer level, and 10 + Dex + Cha unarmored", () => {
    const s = sheet({
      abilityScores: scores({ dex: 14, con: 14, cha: 16 }),
      classes: [{ key: K("class", "sorcerer"), level: 3, subclass: K("subclass", "draconic-sorcery") }],
    });
    expect(s.issues).toEqual([{ code: "class-skill-count", path: "/classes/0/skills", params: { expected: 2, chosen: 0 } }]);
    expect(s.hitPoints.total).toBe(6 + 4 + 4 + 2 * 3 + 3); // d6 max + 2 × 4 fixed + Con 2 × 3 + Resilience 3
    expect(s.armorClass.total).toBe(10 + 2 + 3);
  });
});

describe("magic items, attunement and play state", () => {
  const magic = (slug: string, extra: object = {}) => ({ item: K("magic-item", slug), quantity: 1, equipped: true, ...extra });

  it("adds +N weapons and armor, and only attuned items' effects", () => {
    const s = sheet({
      ...fighter,
      equipment: [
        magic("weapon-1-2-or-3", { base: K("item", "longsword"), variant: "+1" }),
        magic("armor-1-2-or-3", { base: K("item", "chain-mail"), variant: "+2" }),
        magic("ring-of-protection", { attuned: true }),
        magic("cloak-of-protection"), // not attuned: no effect
      ],
    });
    expect(s.issues).toEqual([]);
    expect(s.attacks[0]).toMatchObject({ name: "Longsword +1", toHit: { total: 6 }, damage: "1d8 + 4 Slashing", mastery: "Sap" });
    // Chain Mail 16 + 2, Defense 1 (armored), Ring 1; no Shield this time.
    expect(s.armorClass.total).toBe(20);
    expect(s.abilities.str.save.total).toBe(6); // 5 + Ring 1
    expect(s.attunement).toEqual({ count: 1, limit: 3 });
  });

  it("reads a named weapon's bonus from its text", () => {
    const s = sheet({ ...fighter, equipment: [magic("sun-blade", { base: K("item", "longsword"), attuned: true })] });
    expect(s.attacks[0]).toMatchObject({ name: "Sun Blade (Longsword)", toHit: { total: 7 } }); // Str 3 + PB 2 + 2
  });

  it("sets scores, but never lowers one", () => {
    const weak = sheet({ ...fighter, equipment: [magic("gauntlets-of-ogre-power", { attuned: true })] });
    expect(weak.abilities.str.score.total).toBe(19); // 17 -> 19
    const belt = sheet({ ...fighter, equipment: [magic("belt-of-giant-strength", { attuned: true, variant: "fire" })] });
    expect(belt.abilities.str.score.total).toBe(25);
    const strong = sheet({ ...fighter, abilityScores: { method: "manual", base: { ...fighter.abilityScores.base, str: 18 } }, equipment: [magic("gauntlets-of-ogre-power", { attuned: true })] });
    expect(strong.abilities.str.score.total).toBe(20); // 18 + Soldier 2 = 20 already
  });

  it("flags more than three attuned items", () => {
    const s = sheet({
      ...fighter,
      equipment: ["ring-of-protection", "cloak-of-protection", "amulet-of-health", "headband-of-intellect"].map((m) => magic(m, { attuned: true })),
    });
    expect(s.issues).toEqual([{ code: "attunement-limit", path: "/equipment", params: { count: 4, limit: 3 } }]);
  });

  it("Bracers of Defense need no armor and no Shield", () => {
    const monk: Dnd5eCharacterBuild = {
      abilityScores: { method: "manual", base: { str: 10, dex: 16, con: 10, int: 10, wis: 14, cha: 10 } },
      classes: [{ key: K("class", "monk"), level: 1 }],
    };
    expect(sheet({ ...monk, equipment: [magic("bracers-of-defense", { attuned: true })] }).armorClass.total).toBe(10 + 3 + 2 + 2);
  });

  it("Exhaustion lowers every D20 Test by 2 per level, and Speed by 5 ft.", () => {
    const s = deriveSheet(fighter, rules, { exhaustion: 2 });
    expect(s.exhaustion).toBe(2);
    expect(s.abilities.str.save.total).toBe(5 - 4);
    expect(s.skills.athletics.bonus.total).toBe(5 - 4);
    expect(s.initiative.total).toBe(3 - 4);
    expect(s.attacks[0]?.toHit.total).toBe(5 - 4);
    expect(s.speed.total).toBe(20);
    expect(s.passivePerception.total).toBe(13); // a passive score isn't a roll: unchanged
  });

  it("Grappled, Restrained and similar make Speed 0", () => {
    expect(deriveSheet(fighter, rules, { conditions: ["Grappled"] }).speed.total).toBe(0);
    expect(deriveSheet(fighter, rules, { conditions: ["Poisoned"] }).speed.total).toBe(30);
  });

  it("adds up what is carried against Str × 15 lb", () => {
    const s = sheet(fighter);
    // Chain Mail 55 + Shield 6 + Longsword 3 + Shortbow 2.
    expect(s.carrying).toEqual({ weight: 66, capacity: 17 * 15 });
    const coins = sheet({ ...fighter, equipment: [{ name: "GP", quantity: 100 }] });
    expect(coins.carrying.weight).toBe(2);
  });
});

describe("spell choices", () => {
  const wizard = (spells: Dnd5eCharacterBuild["spells"], level = 1): Dnd5eCharacterBuild => ({
    abilityScores: { method: "manual", base: { str: 8, dex: 14, con: 13, int: 16, wis: 12, cha: 10 } },
    classes: [{ key: K("class", "wizard"), level, skills: ["arcana", "history"] }],
    spells,
  });
  const S = (slug: string, extra: object = {}) => ({ key: K("spell", slug), class: K("class", "wizard"), ...extra });

  it("knows the Wizard's spellbook size", () => {
    expect(sheet(wizard([])).spellcasting[0]?.spellbook).toBe(6);
    expect(sheet(wizard([], 5)).spellcasting[0]?.spellbook).toBe(14); // 6 + 2 × 4
    const cleric = sheet({ abilityScores: { method: "manual", base: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 } }, classes: [{ key: K("class", "cleric"), level: 1, skills: ["insight", "religion"], choices: { "divine-order": "Protector" } }] });
    expect(cleric.spellcasting[0]?.spellbook).toBeUndefined();
  });

  it("accepts a legal level 1 Wizard: 3 cantrips, a 6-spell book with 4 prepared", () => {
    const book = ["magic-missile", "shield", "detect-magic", "sleep", "mage-armor", "find-familiar"];
    const s = sheet(wizard([
      ...["fire-bolt", "mage-hand", "light"].map((c) => S(c)),
      ...book.map((b, i) => S(b, { prepared: i < 4 })),
    ])); // prettier-ignore
    expect(s.issues).toEqual([]);
  });

  it("flags spells off the class list, too high, or too many", () => {
    const s = sheet(wizard([
      S("cure-wounds"), // not a Wizard spell
      S("fireball", { prepared: true }), // level 3 at Wizard 1
      ...["fire-bolt", "mage-hand", "light", "ray-of-frost"].map((c) => S(c)), // 4 cantrips, max 3
      ...["magic-missile", "shield", "detect-magic", "sleep", "mage-armor"].map((b) => S(b, { prepared: true })), // 6 prepared with Fireball, max 4
    ])); // prettier-ignore
    expect(s.issues.map((i) => i.code).sort()).toEqual(["spell-level-too-high", "spell-not-on-list", "too-many-cantrips", "too-many-prepared"]);
    expect(s.issues.find((i) => i.code === "too-many-prepared")?.params).toMatchObject({ count: 6, max: 4 });
  });

  it("checks Magic Initiate against its list", () => {
    const s = sheet({
      ...wizard([]),
      background: { key: K("background", "acolyte"), abilityIncreases: { int: 2, wis: 1 } }, // Magic Initiate (Cleric)
      feats: [{ key: K("feat", "magic-initiate"), source: "background" }],
      spells: [
        { key: K("spell", "guidance"), feat: K("feat", "magic-initiate") },
        { key: K("spell", "fire-bolt"), feat: K("feat", "magic-initiate") }, // not Cleric
        { key: K("spell", "bless"), feat: K("feat", "magic-initiate") },
        { key: K("spell", "cure-wounds"), feat: K("feat", "magic-initiate") }, // a second level 1 spell
      ],
    });
    expect(s.issues.map((i) => i.code).sort()).toEqual(["feat-spell-count", "spell-not-on-list"]);
  });
});

describe("homebrew species", () => {
  const stout: Dnd5eSpecies = {
    kind: "dnd5e.species", schemaVersion: 1, key: "homebrew:species:stoutfolk", name: "Stoutfolk", creatureType: "Humanoid",
    size: { text: "Small", options: ["Small"] }, speed: { text: "25 feet", feet: 25 },
    traits: [{ name: "Hardy", description: "Your Hit Point maximum increases by 2 per level." }],
    source: { pack: "homebrew" }, rules: { hitPointsPerLevel: 2 },
  }; // prettier-ignore
  const withStout = makeRules({ ...(Object.fromEntries(
    ["classes", "subclasses", "species", "backgrounds", "feats", "equipment", "magic-items", "spells", "tables"].map((k) => [k, kind(k)]),
  ) as RulesContent), species: [...(kind("species") as Dnd5eSpecies[]), stout] }); // prettier-ignore

  it("adds its Hit Points per level, speed, size and traits", () => {
    const s = deriveSheet(
      {
        abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
        species: { key: stout.key },
        classes: [{ key: K("class", "wizard"), level: 3, skills: ["arcana", "history"] }],
      },
      withStout,
    );
    // Wizard 3: 6 + 4 + 4, Con +2 per level, Hardy +2 per level.
    expect(s.hitPoints.total).toBe(14 + 6 + 6);
    expect(s.hitPoints.parts).toContainEqual({ source: { type: "species", key: stout.key }, amount: 6 });
    expect(s.speed.total).toBe(25);
    expect(s.size).toBe("Small");
    expect(s.features.map((f) => f.name)).toContain("Hardy");
  });
});

describe("homebrew magic items", () => {
  const item = (slug: string, fields: Partial<Dnd5eMagicItem>): Dnd5eMagicItem => ({
    kind: "dnd5e.magic-item", schemaVersion: 1, key: `homebrew:magic-item:${slug}`, name: slug, metaText: "", category: "Wondrous Item",
    rarityText: "Rare", rarities: [{ rarity: "Rare" }], attunement: { required: true }, source: { pack: "homebrew" }, ...fields,
  }); // prettier-ignore
  const homebrew = [
    item("moon-blade", { category: "Weapon", subtype: "Longsword", rules: { bonus: 2 } }),
    item("moon-ward", { rules: { armorClass: 2, saves: 1 } }),
    item("moon-crown", { rules: { setScore: { ability: "wis", score: 19 }, spellAttack: 1 } }),
    // Named like an SRD item, but it's only what its rules say.
    item("ring-of-protection", { name: "Ring of Protection", attunement: { required: false } }),
  ];
  const withHomebrew = makeRules({ ...(Object.fromEntries(
    ["classes", "subclasses", "species", "backgrounds", "feats", "equipment", "magic-items", "spells", "tables"].map((k) => [k, kind(k)]),
  ) as RulesContent), "magic-items": [...(kind("magic-items") as Dnd5eMagicItem[]), ...homebrew] }); // prettier-ignore
  const use = (slug: string, extra: object = {}) => ({ item: `homebrew:magic-item:${slug}`, quantity: 1, equipped: true, attuned: true, ...extra });

  it("applies the bonuses their rules give", () => {
    const s = deriveSheet({ ...fighter, equipment: [use("moon-blade", { base: K("item", "longsword") }), use("moon-ward"), use("ring-of-protection")] }, withHomebrew);
    expect(s.attacks[0]).toMatchObject({ toHit: { total: 7 }, damage: "1d8 + 5 Slashing" }); // Str 3 + PB 2 + 2
    expect(s.armorClass.total).toBe(10 + 1 + 2); // Dex 1, Moon Ward 2; the homebrew "Ring of Protection" has no rules
    expect(s.abilities.str.save.total).toBe(6); // 5 + Moon Ward 1
  });

  it("sets a score and adds to spell attacks", () => {
    const cleric: Dnd5eCharacterBuild = {
      abilityScores: { method: "manual", base: { str: 10, dex: 12, con: 14, int: 10, wis: 15, cha: 8 } },
      classes: [{ key: K("class", "cleric"), level: 1, skills: ["insight", "religion"] }],
      equipment: [use("moon-crown")],
    };
    const s = deriveSheet(cleric, withHomebrew);
    expect(s.abilities.wis.score.total).toBe(19);
    expect(s.spellcasting[0]?.attack.total).toBe(4 + 2 + 1); // Wis 4, PB 2, crown 1
  });

  it("does nothing until attuned", () => {
    const s = deriveSheet({ ...fighter, equipment: [use("moon-ward", { attuned: false })] }, withHomebrew);
    expect(s.armorClass.total).toBe(11);
  });
});

describe("homebrew feats and backgrounds", () => {
  const feat = (slug: string, fields: Partial<Dnd5eFeat>): Dnd5eFeat => ({
    kind: "dnd5e.feat", schemaVersion: 1, key: `homebrew:feat:${slug}`, name: slug, category: "Origin", repeatable: false,
    source: { pack: "homebrew" }, ...fields,
  }); // prettier-ignore
  const tough = feat("tough", { name: "Tough", rules: { hitPointsPerLevel: 2 } });
  const lookout = feat("lookout", { name: "Lookout", rules: { initiativeAddsProficiency: true, skills: { count: 1, options: ["perception", "survival"] } } });
  const fakeAlert = feat("alert", { name: "Alert" }); // the SRD's name, but no rules of its own
  const farmer: Dnd5eBackground = {
    kind: "dnd5e.background", schemaVersion: 1, key: "homebrew:background:farmer", name: "Farmer",
    abilityScores: ["Strength", "Constitution", "Wisdom"], feat: { text: "Tough", name: "Tough", key: tough.key },
    skills: ["Animal Handling", "Nature"], tool: "Carpenter’s Tools", equipment: { text: "50 GP" }, source: { pack: "homebrew" },
  }; // prettier-ignore
  const withHomebrew = makeRules({
    ...(Object.fromEntries(["classes", "subclasses", "species", "backgrounds", "feats", "equipment", "magic-items", "spells", "tables"].map((k) => [k, kind(k)])) as RulesContent),
    feats: [...(kind("feats") as Dnd5eFeat[]), tough, lookout, fakeAlert],
    backgrounds: [...(kind("backgrounds") as Dnd5eBackground[]), farmer],
  }); // prettier-ignore
  const base: Dnd5eCharacterBuild = {
    abilityScores: { method: "manual", base: { str: 14, dex: 12, con: 14, int: 8, wis: 12, cha: 10 } },
    background: { key: farmer.key, abilityIncreases: { str: 2, con: 1 } },
    classes: [{ key: K("class", "fighter"), level: 3, skills: ["athletics", "intimidation"] }],
    feats: [{ key: tough.key, source: "background" }],
  };

  it("gives a homebrew background's scores, skills and tool, and its feat's Hit Points", () => {
    const s = deriveSheet(base, withHomebrew);
    expect(s.issues).toEqual([]);
    expect(s.abilities.str.score.total).toBe(16);
    expect(s.skills["animal-handling"].proficiency).toBe("proficient");
    expect(s.skills.nature.proficiency).toBe("proficient");
    expect(s.proficiencies.tools).toContain("Carpenter’s Tools");
    // Fighter 3: 10 + 6 + 6, Con +2 per level, Tough +2 per level.
    expect(s.hitPoints.total).toBe(22 + 6 + 6);
    expect(s.hitPoints.parts).toContainEqual({ source: { type: "feat", key: tough.key }, amount: 6 });
  });

  it("reads a homebrew feat's effects from its rules only", () => {
    const lookoutSheet = deriveSheet({ ...base, feats: [...base.feats!, { key: lookout.key, source: "species", skills: ["survival"] }] }, withHomebrew);
    expect(lookoutSheet.initiative.total).toBe(1 + 2); // Dex 1 + PB 2
    expect(lookoutSheet.skills.survival.proficiency).toBe("proficient");
    const alertSheet = deriveSheet({ ...base, feats: [...base.feats!, { key: fakeAlert.key, source: "species" }] }, withHomebrew);
    expect(alertSheet.initiative.total).toBe(1);
  });
});

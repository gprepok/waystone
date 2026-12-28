import type { Dnd5eMonster, Dnd5eSpell } from "@waystone/schema";
import type { CharacterSheet } from "@waystone/system-dnd5e-2024";
import { describe, expect, it } from "vitest";
import { srdEntries } from "../test/srdPack";
import { changeHitPoints, deathSave, dyingState } from "./characterState";
import {
  type Combatant,
  type Fight,
  actionFrom,
  beginFight,
  changeCreatureHp,
  concentrationDc,
  creatureStats,
  criticalDice,
  defaultTarget,
  encounterCombatants,
  fightXp,
  letter,
  namedEntries,
  nextTurn,
  slotFor,
  spellAction,
  turnOrder,
  updateCombatant,
} from "./fights";
import type { Npc } from "./npcs";

const monsters = new Map((srdEntries("monsters") as unknown as Dnd5eMonster[]).map((m) => [m.key, m]));
const TS = "2026-12-28T10:00:00.000Z";
const fight = (combatants: Fight["combatants"]): Fight => ({ name: "Test", startedAt: TS, round: 0, combatants });

describe("creature stats", () => {
  it("reads attacks from the compendium", () => {
    const s = creatureStats({ monster: "srd-5.2:monster:sahuagin-warrior" }, monsters, new Map());
    expect(s).toMatchObject({ armorClass: 12, hitPoints: 22, initiative: 0, xp: 100 });
    expect(s.actions.find((a) => a.name === "Claw")).toMatchObject({ attack: 3, damage: "1d6 + 1" });
    expect(s.actions.find((a) => a.name === "Aquatic Charge")).toMatchObject({ kind: "bonus" });
    expect(s.traits.map((t) => t.name)).toContain("Blood Frenzy");
  });

  it("reads an NPC's printed stat block", () => {
    const npc = {
      id: "01ARYZ6S41041061050R3GG28G", name: "Captain Vex",
      stats: { armorClass: "15 (studded leather)", hitPoints: "52 (8d8 + 16)", initiative: "+5 (15)", challenge: "2 (XP 450; PB +2)",
        abilities: { str: 10, dex: 16, con: 14, int: 12, wis: 12, cha: 16 },
        actions: "***Multiattack.*** Two Scimitar attacks.\n\n***Scimitar.*** *Melee Attack Roll:* +5, reach 5 ft. *Hit:* 6 (1d6 + 3) Slashing damage.",
        traits: "***Sea Legs.*** Never falls Prone on a ship." },
    } as unknown as Npc; // prettier-ignore
    const s = creatureStats({ npcId: npc.id }, monsters, new Map([[npc.id, npc]]));
    expect(s).toMatchObject({ armorClass: 15, hitPoints: 52, initiative: 5, xp: 450 });
    expect(s.actions).toEqual([
      { name: "Multiattack", text: "Two Scimitar attacks." },
      { name: "Scimitar", text: expect.stringContaining("Melee"), attack: 5, damage: "1d6 + 3" },
    ]);
    expect(s.traits).toEqual([{ name: "Sea Legs", text: "Never falls Prone on a ship." }]);
  });

  it("parses printed actions", () => {
    expect(actionFrom("Bite", "*Melee Attack Roll:* -1, reach 5 ft. *Hit:* 2 (1d4) Piercing damage.")).toMatchObject({ attack: -1, damage: "1d4" });
    expect(namedEntries("***Pack Tactics.*** Advantage near allies.")).toEqual([{ name: "Pack Tactics", text: "Advantage near allies." }]);
  });
});

describe("characters' spells", () => {
  const spells = new Map((srdEntries("spells") as unknown as Dnd5eSpell[]).map((s) => [s.key.slice(s.key.lastIndexOf(":") + 1), s]));
  const caster = (level: number) => ({ attack: 5, dc: 13, modifier: 3, level });

  it("reads spell attacks, saves, damage and healing from the description", () => {
    expect(spellAction(spells.get("fire-bolt")!, caster(1))).toMatchObject({ attack: 5, damage: "1d10", spellLevel: 0 });
    expect(spellAction(spells.get("sacred-flame")!, caster(1))).toMatchObject({ save: { ability: "Dexterity", dc: 13, half: false }, damage: "1d8" });
    expect(spellAction(spells.get("burning-hands")!, caster(1))).toMatchObject({ save: { ability: "Dexterity", dc: 13, half: true }, damage: "3d6", spellLevel: 1 });
    expect(spellAction(spells.get("magic-missile")!, caster(1))).toMatchObject({ damage: "1d4 + 1" });
    const cure = spellAction(spells.get("cure-wounds")!, caster(1));
    expect(cure).toMatchObject({ heal: "2d8 + 3" });
    expect(cure.damage).toBeUndefined();
  });

  it("grows a cantrip's damage with the character's level", () => {
    expect(spellAction(spells.get("fire-bolt")!, caster(5)).damage).toBe("2d10");
    expect(spellAction(spells.get("fire-bolt")!, caster(17)).damage).toBe("4d10");
  });

  it("reads a monster's saving throw action", () => {
    const consume = creatureStats({ monster: "srd-5.2:monster:aboleth" }, monsters, new Map()).actions.find((a) => a.name === "Consume Memories");
    expect(consume).toMatchObject({ save: { ability: "Intelligence", dc: 16, half: true }, damage: "3d6" });
  });

  it("casts with the lowest free slot at the spell's level or above", () => {
    const sheet = { spellSlots: [2, 1], pactMagic: undefined } as unknown as CharacterSheet;
    expect(slotFor(sheet, {}, 1)).toEqual({ key: "1", level: 1, left: 2 });
    expect(slotFor(sheet, { "1": 2 }, 1)).toEqual({ key: "2", level: 2, left: 1 });
    expect(slotFor(sheet, { "1": 2, "2": 1 }, 1)).toBeUndefined();
    expect(slotFor({ spellSlots: [], pactMagic: { slots: 2, slotLevel: 3 } } as unknown as CharacterSheet, {}, 1)).toEqual({ key: "pact", level: 3, left: 2 });
  });
});

describe("the turn order", () => {
  it("names several of the same monster A, B, C… with rolled initiative", () => {
    const encounter = { monsters: [{ id: "g", monster: "srd-5.2:monster:sahuagin-warrior", count: 3 }] } as never;
    let n = 10;
    const list = encounterCombatants(encounter, monsters, new Map(), (bonus) => n++ + bonus);
    expect(list.map((c) => [c.name, c.initiative, c.hitPoints, c.armorClass])).toEqual([
      ["Sahuagin Warrior A", 10, 22, 12],
      ["Sahuagin Warrior B", 11, 22, 12],
      ["Sahuagin Warrior C", 12, 22, 12],
    ]);
    expect(letter(26)).toBe("AA");
  });

  it("goes highest first, skips those out of the fight and counts rounds", () => {
    let f = fight([
      { id: "a", name: "Mira", characterId: "01ARYZ6S41041061050R3GG28D", initiative: 12 },
      { id: "b", name: "Bandit A", initiative: 17, hitPoints: 11, maxHitPoints: 11 },
      { id: "c", name: "Bandit B", initiative: 5, hitPoints: 11, maxHitPoints: 11, defeated: true },
      { id: "d", name: "Tobin", characterId: "01ARYZ6S41041061050R3GG28F", initiative: 12 },
    ]);
    expect(turnOrder(f).map((c) => c.id)).toEqual(["b", "a", "d", "c"]); // ties: the order they joined
    f = beginFight(f);
    expect([f.round, f.turn]).toEqual([1, "b"]);
    f = nextTurn(nextTurn(f));
    expect([f.round, f.turn]).toEqual([1, "d"]);
    f = nextTurn(f); // Bandit B is out: round 2 begins
    expect([f.round, f.turn]).toEqual([2, "b"]);
    // Removing the one whose turn it is passes the turn on.
    f = updateCombatant(f, "b", () => null);
    expect([f.round, f.turn, f.combatants.length]).toEqual([2, "a", 3]);
  });
});

describe("creatures' Hit Points", () => {
  it("takes temporary HP first and is out of the fight at 0", () => {
    let c: Combatant = { id: "x", name: "Bandit", hitPoints: 11, maxHitPoints: 11, tempHitPoints: 3 };
    c = changeCreatureHp(c, "damage", 5);
    expect(c).toEqual({ id: "x", name: "Bandit", hitPoints: 9, maxHitPoints: 11 });
    const down = changeCreatureHp(c, "damage", 20);
    expect(down).toMatchObject({ hitPoints: 0, defeated: true });
    expect(changeCreatureHp(down, "heal", 4)).toEqual({ id: "x", name: "Bandit", hitPoints: 4, maxHitPoints: 11 });
    expect(changeCreatureHp(c, "heal", 50).hitPoints).toBe(11);
  });

  it("asks a concentration save of DC 10 or half the damage, up to 30", () => {
    expect([concentrationDc(4), concentrationDc(25), concentrationDc(90)]).toEqual([10, 12, 30]);
  });

  it("counts the defeated creatures' XP, or all of them when the party won", () => {
    const f = fight([
      { id: "a", name: "Mira", characterId: "01ARYZ6S41041061050R3GG28D" },
      { id: "b", name: "Sahuagin A", monster: "srd-5.2:monster:sahuagin-warrior", defeated: true },
      { id: "c", name: "Sahuagin B", monster: "srd-5.2:monster:sahuagin-warrior" },
    ]);
    expect(fightXp(f, monsters, new Map(), false)).toBe(100);
    expect(fightXp(f, monsters, new Map(), true)).toBe(200);
  });
});

describe("death saves", () => {
  it("counts successes and failures; a 1 is two failures, a 20 brings them back", () => {
    let s = deathSave({ hitPoints: 0 }, "success");
    s = deathSave(s, "natural1");
    expect(s.deathSaves).toEqual({ successes: 1, failures: 2 });
    expect(dyingState(s)).toBe("rolling");
    expect(dyingState(deathSave(s, "failure"))).toBe("dead");
    expect(deathSave(s, "natural20")).toEqual({ hitPoints: 1 });
    expect(dyingState(deathSave(deathSave(s, "success"), "success"))).toBe("stable");
  });

  it("a critical hit at 0 HP is two failures; massive damage kills outright", () => {
    expect(changeHitPoints({ hitPoints: 0 }, 20, "damage", 3, true).deathSaves).toEqual({ failures: 2 });
    // 12 HP left, 32 damage: 20 left over, as much as the maximum.
    expect(dyingState(changeHitPoints({ hitPoints: 12 }, 20, "damage", 32))).toBe("dead");
    expect(dyingState(changeHitPoints({ hitPoints: 12 }, 20, "damage", 31))).toBe("rolling");
    expect(changeHitPoints({ hitPoints: 12 }, 20, "damage", 31).deathSaves).toBeUndefined();
  });

  it("doubles a critical hit's dice, not its modifier", () => {
    expect(criticalDice("1d6 + 1")).toBe("2d6 + 1");
    expect(criticalDice("2d8 + 1d6 + 3")).toBe("4d8 + 2d6 + 3");
  });

  it("aims at the other side first", () => {
    const order = [
      { id: "a", name: "Mira", characterId: "01ARYZ6S41041061050R3GG28D" },
      { id: "b", name: "Bandit A", defeated: true },
      { id: "c", name: "Bandit B" },
    ];
    expect(defaultTarget(order[0]!, order)?.id).toBe("c");
    expect(defaultTarget(order[2]!, order)?.id).toBe("a");
  });

  it("damage at 0 HP is a failure, and healing resets them", () => {
    const hurt = changeHitPoints({ hitPoints: 0, deathSaves: { successes: 1 } }, 20, "damage", 3);
    expect(hurt.deathSaves).toEqual({ successes: 1, failures: 1 });
    const healed = changeHitPoints(hurt, 20, "heal", 5);
    expect(healed.hitPoints).toBe(5);
    expect(healed.deathSaves).toBeUndefined();
  });
});

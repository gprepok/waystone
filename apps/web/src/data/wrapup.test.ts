import { describe, expect, it } from "vitest";
import type { LoggedEvent } from "../storage";
import type { Encounter } from "./encounters";
import type { Quest } from "./quests";
import { addLoot, draftRecap, sessionLoot, sessionXp, splitCoins } from "./wrapup";

const ev = (type: string, data: Record<string, unknown>, i = 0): LoggedEvent => ({ id: `e${i}`, ts: "2026-12-28T10:00:00.000Z", type, schemaVersion: 1, data });
const TS = "2026-12-28T10:00:00.000Z";
const encounter = (id: string, name: string, treasure: Encounter["treasure"]): Encounter =>
  ({ kind: "encounter", schemaVersion: 1, id, campaignId: "c", name, status: "ready", visibility: "dm", createdAt: TS, updatedAt: TS, treasure }) as Encounter;
const quest = (id: string, name: string, rewards: Quest["rewards"]): Quest =>
  ({ kind: "quest", schemaVersion: 1, id, campaignId: "c", name, status: "completed", visibility: "dm", createdAt: TS, updatedAt: TS, rewards }) as Quest;

describe("the session's loot and XP", () => {
  const raiders = encounter("E1", "Sahuagin raiders", [
    { id: "gp", type: "coins", amount: 40, unit: "gp", visibility: "dm" },
    { id: "spear", type: "item", item: "srd-5.2:item:spear", quantity: 3, visibility: "dm" },
  ]);
  const fled = encounter("E2", "Sharks", [{ id: "x", type: "other", text: "A shark tooth", visibility: "dm" }]);
  const crown = quest("Q1", "The Drowned Crown", [
    { id: "xp", type: "xp", amount: 300, visibility: "players" },
    { id: "ship", type: "other", text: "A ship of their own", visibility: "dm" },
  ]);
  const undone = quest("Q2", "Smugglers' Run", [{ id: "gp", type: "coins", amount: 500, unit: "gp", visibility: "dm" }]);
  const events = [
    ev("fight.ended", { name: "Sahuagin raiders", encounterId: "E1", outcome: "won", xp: 200 }),
    ev("fight.ended", { name: "Sharks", encounterId: "E2", outcome: "ended", xp: 0 }),
    ev("quest.status", { questId: "Q1", to: "completed" }),
    ev("quest.status", { questId: "Q2", to: "completed" }),
    ev("quest.status", { questId: "Q2", to: "active" }), // not completed after all
  ];

  it("hands out won fights' treasure and completed quests' rewards, not XP", () => {
    const loot = sessionLoot(events, [raiders, fled], [crown, undone]);
    expect(loot.map((l) => [l.source.name, l.reward.id])).toEqual([
      ["Sahuagin raiders", "gp"],
      ["Sahuagin raiders", "spear"],
      ["The Drowned Crown", "ship"],
    ]);
  });

  it("counts the XP of fights and completed quests", () => {
    expect(sessionXp(events, [crown, undone])).toEqual([
      { kind: "fight", name: "Sahuagin raiders", xp: 200 },
      { kind: "quest", name: "The Drowned Crown", xp: 300 },
    ]);
  });

  it("brings the treasure and XP of encounters resolved without a fight, and of loot found", () => {
    const trap = { ...encounter("E3", "The shrine's trap", [{ id: "pot", type: "item", item: "srd-5.2:item:potion-of-healing", quantity: 2, visibility: "dm" }]), xp: 100 } as Encounter;
    const skipped = { ...encounter("E4", "The toll bridge", [{ id: "gp", type: "coins", amount: 10, unit: "gp", visibility: "dm" }]), xp: 50 } as Encounter;
    const found = { ...encounter("E5", "Found at The Drowned Anchor", [{ id: "gp", type: "coins", amount: 35, unit: "gp", visibility: "players" }]), found: true } as Encounter;
    // A won fight's own XP comes on top of its creatures'.
    const bonus = { ...raiders, xp: 50 } as Encounter;
    const log = [
      ...events,
      ev("encounter.resolved", { encounterId: "E3", name: "The shrine's trap", outcome: "resolved" }),
      ev("encounter.resolved", { encounterId: "E4", name: "The toll bridge", outcome: "passed" }),
      ev("encounter.resolved", { encounterId: "E5", name: "Found at The Drowned Anchor", outcome: "found" }),
    ];
    const all = [bonus, fled, trap, skipped, found];
    expect(sessionLoot(log, all, []).map((l) => [l.source.how, l.source.name, l.reward.id])).toEqual([
      ["fight", "Sahuagin raiders", "gp"],
      ["fight", "Sahuagin raiders", "spear"],
      ["resolved", "The shrine's trap", "pot"],
      ["found", "Found at The Drowned Anchor", "gp"],
    ]);
    expect(sessionXp(log, [crown], all)).toEqual([
      { kind: "fight", name: "Sahuagin raiders", xp: 250 },
      { kind: "resolved", name: "The shrine's trap", xp: 100 },
      { kind: "quest", name: "The Drowned Crown", xp: 300 },
    ]);
  });

  it("splits coins as evenly as they go", () => {
    expect(splitCoins(40, 3)).toEqual([14, 13, 13]);
    expect(splitCoins(5, 0)).toEqual([]);
  });

  it("puts items and coins in a character's equipment", () => {
    const build = { classes: [], equipment: [{ name: "GP", quantity: 5 }, { item: "srd-5.2:item:spear", quantity: 1, equipped: true }] } as never;
    const spears = addLoot(build, { id: "s", type: "item", item: "srd-5.2:item:spear", quantity: 3, visibility: "dm" });
    expect(spears.equipment).toEqual([{ name: "GP", quantity: 5 }, { item: "srd-5.2:item:spear", quantity: 1, equipped: true }, { item: "srd-5.2:item:spear", quantity: 3 }]);
    // More of an unworn item adds to it.
    expect(addLoot(spears, { id: "s", type: "item", item: "srd-5.2:item:spear", quantity: 2, visibility: "dm" }).equipment?.[2]).toEqual({ item: "srd-5.2:item:spear", quantity: 5 });
    const coins = { id: "c", type: "coins" as const, amount: 40, unit: "gp" as const, visibility: "dm" as const };
    expect(addLoot(build, coins, 14).equipment?.[0]).toEqual({ name: "GP", quantity: 19 });
    expect(addLoot(build, { ...coins, unit: "sp" }).equipment?.[2]).toEqual({ name: "SP", quantity: 40 });
  });
});

describe("the recap's draft", () => {
  it("tells what happened from the log, with names as mentions", () => {
    const events = [
      ev("scene.enter", { locationId: "L1", name: "The Drowned Anchor" }),
      ev("npc.met", { npcId: "N1", name: "Captain Vex" }),
      ev("npc.met", { npcId: "N1", name: "Captain Vex" }),
      ev("npc.attitude", { npcId: "N1", to: "friendly" }),
      ev("roll", { label: "Mira: Perception", total: 18 }),
      ev("note", { text: "Alex suspects the mayor" }),
      ev("quest.status", { questId: "Q1", name: "Into the Fog", to: "active" }),
      ev("scene.enter", { locationId: "L2", name: "The Old Lighthouse" }),
      ev("secret.found", { text: "Someone lights the lamp at midnight." }),
      ev("fight.ended", { name: "Smugglers", outcome: "won", xp: 450 }),
      ev("character.levelUp", { characterId: "C1", level: 2 }),
      ev("stash.changed", { kind: "sold", what: "4 × Rubies", coins: { gp: 200 } }),
      ev("stash.changed", { kind: "spent", coins: { gp: 35 }, note: "a rowing boat" }),
      ev("stash.changed", { kind: "given", what: "Rope" }),
    ];
    const names = {
      place: (id: string) => ({ L1: "The Drowned Anchor", L2: "The Old Lighthouse" })[id],
      npc: (id: string) => (id === "N1" ? "Captain Vex" : undefined),
      quest: (id: string) => (id === "Q1" ? "Into the Fog" : undefined),
      character: (id: string) => (id === "C1" ? "Mira" : undefined),
      attitude: (a: string) => a,
    };
    const lines: Record<string, string> = {
      entered: "The party went to {{place}}.",
      met: "They met {{name}}.",
      attitude: "{{name}} became {{attitude}}.",
      learned: "They learned: {{text}}.",
      "quest.active": "They took on {{quest}}.",
      fightWon: "They fought {{name}} and won.",
      levelUp: "{{name}} reached level {{level}}.",
      sold: "They sold {{what}} for {{coins}}.",
      spentOn: "They spent {{coins}} on {{note}}.",
    };
    const text = (key: string, values: Record<string, unknown>) => (lines[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k]));
    expect(draftRecap(events, names, text)).toBe(
      [
        "The party went to @[The Drowned Anchor](location:L1). They met @[Captain Vex](npc:N1). @[Captain Vex](npc:N1) became friendly. They took on @[Into the Fog](quest:Q1).",
        "The party went to @[The Old Lighthouse](location:L2). They learned: Someone lights the lamp at midnight. They fought Smugglers and won. @[Mira](character:C1) reached level 2. They sold 4 × Rubies for 200 gp. They spent 35 gp on a rowing boat.",
      ].join("\n\n"),
    );
  });
});

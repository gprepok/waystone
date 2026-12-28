import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { validateDocument } from "@waystone/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../content/api";
import { clearRulesCache } from "../../content/rules";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const PLAYER_ID = "01ARYZ6S41041061050R3GG28C";
const MIRA = "01ARYZ6S41041061050R3GG28D";
const SESSION_ID = "01ARYZ6S41041061050R3GG28S";
const ENCOUNTER_ID = "01ARYZ6S41041061050R3GG28E";
const CAMPAIGN_DIR = `worlds/sunken-${WORLD_ID}/campaigns/crown-${CAMPAIGN_ID}`;
const SESSION_PATH = `${CAMPAIGN_DIR}/sessions/${SESSION_ID}.json`;
const ENCOUNTER_PATH = `${CAMPAIGN_DIR}/encounters/${ENCOUNTER_ID}.json`;
const CHARACTER_PATH = `${CAMPAIGN_DIR}/characters/${MIRA}.json`;
const TS = "2026-12-27T10:00:00.000Z";

function seed() {
  const server = fakeServer();
  server.put(`worlds/sunken-${WORLD_ID}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/campaign.json`, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/players/${PLAYER_ID}.json`, {
    kind: "player", schemaVersion: 1, id: PLAYER_ID, name: "Alex", active: true, createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(CHARACTER_PATH, {
    kind: "character", schemaVersion: 1, id: MIRA, campaignId: CAMPAIGN_ID, playerId: PLAYER_ID, name: "Mira",
    system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
    build: {
      abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
      classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }],
      spells: [
        { key: "srd-5.2:spell:fire-bolt", class: "srd-5.2:class:wizard" },
        { key: "srd-5.2:spell:burning-hands", class: "srd-5.2:class:wizard", prepared: true },
      ],
    },
  }); // prettier-ignore
  server.put(ENCOUNTER_PATH, {
    kind: "encounter", schemaVersion: 1, id: ENCOUNTER_ID, campaignId: CAMPAIGN_ID, name: "Sahuagin raiders", status: "ready",
    monsters: [{ id: "g", monster: "srd-5.2:monster:sahuagin-warrior", count: 2 }], visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(SESSION_PATH, {
    kind: "session", schemaVersion: 1, id: SESSION_ID, campaignId: CAMPAIGN_ID, number: 1, name: "Session 1",
    startedAt: new Date(Date.now() - 60_000).toISOString(), visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(() => {
  clearContentCache();
  clearRulesCache();
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the combat tracker", () => {
  it("runs a fight from an encounter: initiative, turns, damage, the end and its XP", async () => {
    const server = seed();
    renderApp(`/sessions/${SESSION_ID}?mode=play`);
    const start = await screen.findByRole("button", { name: "Start fight: Sahuagin raiders" });
    await vi.waitFor(() => expect(start).toBeEnabled());
    fireEvent.click(start);

    // Initiative: the monsters' is rolled, the player gives theirs.
    const fight = await screen.findByRole("region", { name: "Roll initiative" });
    expect(within(fight).getByText("Sahuagin Warrior A")).toBeInTheDocument();
    const begin = within(fight).getByRole("button", { name: "Begin round 1" });
    expect(begin).toBeDisabled();
    fireEvent.change(within(fight).getByLabelText("Initiative: Mira"), { target: { value: "25" } });
    fireEvent.click(begin);

    const round = await screen.findByRole("region", { name: "Round 1" });
    const order = within(round).getByRole("list", { name: "Turn order" });
    await vi.waitFor(() => expect(within(order).getAllByRole("button")).toHaveLength(3));
    expect(within(order).getAllByRole("button")[0]).toHaveAccessibleName("Mira, initiative 25, their turn");
    expect(validateDocument("session", server.files.get(SESSION_PATH)?.data)).toMatchObject({ ok: true });

    // Mira's turn: her damage goes to a foe (the first sahuagin standing), from her own card.
    const mira = await within(round).findByRole("region", { name: "Mira in the fight" });
    const target = within(mira).getByLabelText("Target") as HTMLSelectElement;
    const foe = target.selectedOptions[0]?.textContent ?? "";
    expect(foe).toMatch(/^Sahuagin Warrior [AB] \(AC 12\)$/);
    const foeName = foe.replace(" (AC 12)", "");

    // Her player rolls Fire Bolt at the table: 15 to hit against AC 12, then 7 damage.
    // From the rules, which load while the page does: wait for them under a busy test run.
    const spells = await within(mira).findByRole("list", { name: "Weapons and spells" }, { timeout: 10_000 });
    expect(within(spells).getByText(/\+4 to hit · 1d10/)).toBeInTheDocument(); // INT 15 + proficiency 2
    expect(within(spells).getByText(/DC 12 Dex · 3d6/)).toBeInTheDocument(); // Burning Hands
    fireEvent.click(within(mira).getByRole("button", { name: `Fire Bolt on ${foeName}` }));
    const bolt = await within(mira).findByRole("group", { name: "Attack roll" });
    expect(within(bolt).getByLabelText("Attack roll")).toHaveValue(null); // nothing rolled for her
    fireEvent.change(within(bolt).getByLabelText("Attack roll"), { target: { value: "15" } });
    expect(bolt).toHaveTextContent(`Fire Bolt: 15 against AC 12, a hit on ${foeName}.`);
    fireEvent.click(within(bolt).getByRole("button", { name: "It hits" }));
    const boltDamage = await within(mira).findByRole("group", { name: "Damage roll" });
    expect(boltDamage).toHaveTextContent("Damage dice: 1d10.");
    fireEvent.change(within(boltDamage).getByLabelText("Damage"), { target: { value: "7" } });
    fireEvent.click(within(boltDamage).getByRole("button", { name: `Damage ${foeName} (7)` }));
    expect(await within(mira).findByRole("status")).toHaveTextContent(`Mira deals 7 damage to ${foeName}.`);
    await vi.waitFor(() => expect(server.events.find((e) => e.type === "fight.hp")?.data).toMatchObject({ name: foeName, amount: 7, hp: 15, by: "Mira" }));
    // She rolled her own dice: her initiative, attack and damage are logged as rolled at the table.
    const tableRolls = server.events.filter((e) => e.type === "roll").map((e) => e.data);
    expect(tableRolls).toEqual([
      expect.objectContaining({ label: "Mira: Initiative", expression: "1d20 + 2", total: 25, dice: [], table: true, characterId: MIRA }),
      expect.objectContaining({ label: `Mira: Fire Bolt against ${foeName}`, expression: "1d20 + 4", total: 15, table: true }),
      expect.objectContaining({ label: "Mira: Fire Bolt damage", expression: "1d10", total: 7, table: true }),
    ]);

    // Then 30 more, typed straight in: it's out of the fight.
    fireEvent.change(within(mira).getByLabelText("Amount"), { target: { value: "30" } });
    fireEvent.click(within(mira).getByRole("button", { name: `Damage ${foeName}` }));
    await vi.waitFor(() => expect(within(mira).getByRole("status")).toHaveTextContent(`Mira deals 30 damage to ${foeName}. ${foeName} is out of the fight.`));
    await vi.waitFor(() => {
      const f = server.files.get(SESSION_PATH)?.data.fight as { combatants: { defeated?: boolean }[] };
      expect(f.combatants.filter((c) => c.defeated)).toHaveLength(1);
    });
    await vi.waitFor(() => expect(server.events.filter((e) => e.type === "fight.hp")[1]?.data).toMatchObject({ name: foeName, amount: 30, hp: 0, by: "Mira" }));

    // The other sahuagin's turn: its Claw goes at Mira; a hit rolls the damage onto her sheet.
    fireEvent.click(within(round).getByRole("button", { name: "Next turn" }));
    const card = await within(round).findByRole("region", { name: /^Sahuagin Warrior [AB] in the fight$/ });
    await within(card).findByRole("heading", { name: /’s turn$/ });
    expect(within(round).getByText(/Blood Frenzy/)).toBeInTheDocument();
    // The DM's creature rolls here: the attack at once, and on a hit its damage.
    fireEvent.click(within(card).getByRole("button", { name: "Claw on Mira" }));
    const attack = await within(card).findByRole("group", { name: "Attack roll" });
    expect(attack).toHaveTextContent(/Claw: (\d+ against AC \d+, a (hit on Mira|miss)\.|a natural 20, a critical hit on Mira!)/);
    fireEvent.click(within(attack).getByRole("button", { name: /^(It hits|Critical hit)$/ }));
    const claw = await within(card).findByRole("group", { name: "Damage roll" });
    expect(claw).toHaveTextContent(/Damage dice: (1d6 \+ 1|2d6 \+ 1)\./);
    fireEvent.click(within(claw).getByRole("button", { name: /^Damage Mira \(\d+\)$/ }));
    expect(await within(card).findByRole("status")).toHaveTextContent(/deals \d+ damage to Mira\./);
    await vi.waitFor(() => expect((server.files.get(CHARACTER_PATH)?.data.state as { hitPoints?: number } | undefined)?.hitPoints).toBeDefined());
    expect(server.events.find((e) => e.type === "character.hp")?.data).toMatchObject({ characterId: MIRA, kind: "damage", by: expect.stringMatching(/^Sahuagin Warrior/) });

    // End it: won, so both sahuagin count (100 XP each), and the encounter is fought.
    fireEvent.click(within(round).getByRole("button", { name: "End fight" }));
    fireEvent.click(await within(round).findByRole("button", { name: "The party won (200 XP)" }));
    await vi.waitFor(() => expect(server.files.get(SESSION_PATH)?.data.fight).toBeUndefined());
    await vi.waitFor(() => expect(server.files.get(ENCOUNTER_PATH)?.data.status).toBe("done"));
    const ended = server.events.find((e) => e.type === "fight.ended");
    expect(ended?.data).toMatchObject({ name: "Sahuagin raiders", encounterId: ENCOUNTER_ID, xp: 200, outcome: "won", rounds: 1 });
    expect(await screen.findByText("Fight won: Sahuagin raiders")).toBeInTheDocument();
  });

  it("puts a character's damage on their sheet and tracks their death saves", async () => {
    const server = seed();
    renderApp(`/sessions/${SESSION_ID}?mode=play`);
    const improvise = await screen.findByRole("button", { name: "Improvise a fight" });
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Start fight: Sahuagin raiders" })).toBeEnabled());
    fireEvent.click(improvise);
    const fight = await screen.findByRole("region", { name: "Roll initiative" });
    fireEvent.change(within(fight).getByLabelText("Initiative: Mira"), { target: { value: "12" } });
    fireEvent.click(within(fight).getByRole("button", { name: "Begin round 1" }));

    const card = await screen.findByRole("region", { name: "Mira in the fight" });
    // 10 damage: down to 0 (a level-1 wizard has 8 HP), but not enough left over to kill outright.
    fireEvent.change(within(card).getByLabelText("Amount"), { target: { value: "10" } });
    fireEvent.click(within(card).getByRole("button", { name: "Damage Mira" }));
    expect(await within(card).findByRole("status")).toHaveTextContent("Mira takes 10 damage. Mira drops to 0 HP and is dying.");
    await vi.waitFor(() => expect((server.files.get(CHARACTER_PATH)?.data.state as { hitPoints?: number })?.hitPoints).toBe(0));

    const saves = await within(card).findByRole("group", { name: "Death saves" });
    fireEvent.click(within(saves).getByRole("button", { name: "Failure" }));
    await vi.waitFor(() => expect((server.files.get(CHARACTER_PATH)?.data.state as { deathSaves?: unknown })?.deathSaves).toEqual({ failures: 1 }));
    expect(await within(saves).findByLabelText("1 failure")).toBeInTheDocument();
    expect(validateDocument("character", server.files.get(CHARACTER_PATH)?.data)).toMatchObject({ ok: true });
  });

  it("logs a roll made at the table, for the record", async () => {
    const server = seed();
    renderApp(`/sessions/${SESSION_ID}?mode=play`);
    const form = await screen.findByRole("form", { name: "Log a roll for Mira" });
    fireEvent.change(within(form).getByLabelText("For"), { target: { value: "Perception" } });
    fireEvent.change(within(form).getByLabelText("Total"), { target: { value: "18" } });
    fireEvent.change(within(form).getByLabelText("Natural"), { target: { value: "20" } });
    fireEvent.click(within(form).getByRole("button", { name: "Log roll" }));
    await vi.waitFor(() =>
      expect(server.events.find((e) => e.type === "roll")?.data).toMatchObject({ label: "Mira: Perception", total: 18, natural: 20, table: true, characterId: MIRA, sessionId: SESSION_ID }),
    );
    // In the session log, with the app's own rolls.
    expect(await screen.findByText("Mira: Perception")).toBeInTheDocument();
    expect(screen.getAllByText("18 · Natural 20 · rolled at the table").length).toBeGreaterThan(0);
  });
});

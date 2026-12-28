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

    // Next: a sahuagin's turn, with its attacks to roll.
    fireEvent.click(within(round).getByRole("button", { name: "Next turn" }));
    const card = await within(round).findByRole("region", { name: /^Sahuagin Warrior [AB] in the fight$/ });
    await within(card).findByRole("heading", { name: /’s turn$/ });
    expect(within(card).getByRole("button", { name: "+3 to hit" })).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "1d6 + 1" })).toBeInTheDocument();
    expect(within(round).getByText(/Blood Frenzy/)).toBeInTheDocument();

    // Hit it for 30: it's out of the fight, and its turn passes on.
    fireEvent.change(within(card).getByLabelText("Amount"), { target: { value: "30" } });
    fireEvent.click(within(card).getByRole("button", { name: "Damage" }));
    await vi.waitFor(() => {
      const f = server.files.get(SESSION_PATH)?.data.fight as { combatants: { defeated?: boolean }[] };
      expect(f.combatants.filter((c) => c.defeated)).toHaveLength(1);
    });
    await vi.waitFor(() => expect(server.events.some((e) => e.type === "fight.defeated")).toBe(true));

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
    fireEvent.change(within(card).getByLabelText("Amount"), { target: { value: "50" } });
    fireEvent.click(within(card).getByRole("button", { name: "Damage" }));
    await vi.waitFor(() => expect((server.files.get(CHARACTER_PATH)?.data.state as { hitPoints?: number })?.hitPoints).toBe(0));

    const saves = await within(card).findByRole("group", { name: "Death saves" });
    fireEvent.click(within(saves).getByRole("button", { name: "Failure" }));
    await vi.waitFor(() => expect((server.files.get(CHARACTER_PATH)?.data.state as { deathSaves?: unknown })?.deathSaves).toEqual({ failures: 1 }));
    expect(await within(saves).findByLabelText("1 failure")).toBeInTheDocument();
    expect(validateDocument("character", server.files.get(CHARACTER_PATH)?.data)).toMatchObject({ ok: true });
  });
});

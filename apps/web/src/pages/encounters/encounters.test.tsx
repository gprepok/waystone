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
const NPC_ID = "01ARYZ6S41041061050R3GG28G";
const WRECK = "01ARYZ6S41041061050R3GG28H";
const SESSION_ID = "01ARYZ6S41041061050R3GG28S";
const ENCOUNTER_ID = "01ARYZ6S41041061050R3GG28E";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const CAMPAIGN_DIR = `${WORLD_DIR}/campaigns/crown-${CAMPAIGN_ID}`;
const TS = "2026-12-27T10:00:00.000Z";

const character = (id: string, name: string, level: number) => ({
  kind: "character", schemaVersion: 1, id, campaignId: CAMPAIGN_ID, playerId: PLAYER_ID, name,
  system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
  build: {
    abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
    classes: [{ key: "srd-5.2:class:wizard", level, skills: ["arcana", "history"] }],
  },
}); // prettier-ignore

/** A party of two level-2 characters: budgets Low 200, Moderate 300, High 400. */
function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/campaign.json`, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", partyLocationId: WRECK,
    createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/players/${PLAYER_ID}.json`, {
    kind: "player", schemaVersion: 1, id: PLAYER_ID, name: "Alex", active: true, createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/characters/01ARYZ6S41041061050R3GG28D.json`, character("01ARYZ6S41041061050R3GG28D", "Mira", 2));
  server.put(`${CAMPAIGN_DIR}/characters/01ARYZ6S41041061050R3GG28F.json`, character("01ARYZ6S41041061050R3GG28F", "Tobin", 2));
  server.put(`${WORLD_DIR}/entities/npcs/${NPC_ID}.json`, {
    kind: "npc", schemaVersion: 1, id: NPC_ID, worldId: WORLD_ID, name: "Captain Vex", category: "npc",
    stats: { challenge: "1 (XP 200; PB +2)" }, visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/locations/${WRECK}.json`, {
    kind: "location", schemaVersion: 1, id: WRECK, worldId: WORLD_ID, name: "Wreck of the Sea Queen", type: "landmark",
    visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const encounterFile = (server: ReturnType<typeof fakeServer>) =>
  [...server.files.entries()].find(([p]) => p.startsWith(`${CAMPAIGN_DIR}/encounters/`)) ?? ["", undefined];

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

describe("encounters", () => {
  it("builds an encounter from monsters and NPCs and rates it for the party", async () => {
    const server = seed();
    renderApp(`/campaigns/${CAMPAIGN_ID}?tab=encounters`);
    fireEvent.click(await screen.findByRole("button", { name: "New encounter" }));

    // Straight into its editor.
    const name = await screen.findByLabelText("Name");
    fireEvent.change(name, { target: { value: "Sahuagin raiders" } });
    await screen.findByRole("option", { name: "Wreck of the Sea Queen" });
    fireEvent.change(screen.getByLabelText("Where"), { target: { value: WRECK } });
    const add = screen.getByLabelText("Add a monster or NPC");
    await within(add).findByRole("option", { name: "Sahuagin Warrior (CR 1/2)" });
    fireEvent.change(add, { target: { value: "m|srd-5.2:monster:sahuagin-warrior" } });
    fireEvent.click(screen.getByRole("button", { name: "Add monster" }));
    fireEvent.change(add, { target: { value: "m|srd-5.2:monster:sahuagin-warrior" } });
    fireEvent.click(screen.getByRole("button", { name: "Add monster" })); // counts it up
    fireEvent.click(screen.getByRole("button", { name: "One more Sahuagin Warrior" }));
    expect(screen.getByLabelText("3 × Sahuagin Warrior")).toBeInTheDocument();
    // 300 XP: Moderate for two level-2 characters.
    expect(screen.getByText("300 XP")).toBeInTheDocument();
    expect(screen.getByText("Moderate", { selector: "span" })).toBeInTheDocument();

    fireEvent.change(add, { target: { value: `n|${NPC_ID}` } });
    fireEvent.click(screen.getByRole("button", { name: "Add monster" }));
    expect(screen.getByText("500 XP")).toBeInTheDocument();
    expect(screen.getByText("Beyond High")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Coins" }));
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "120" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    // The encounter's page.
    expect(await screen.findByRole("heading", { name: /^Monsters/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Captain Vex" })).toBeInTheDocument();
    expect(screen.getByText("120 gp")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /500 XP against budgets of Low 200, Moderate 300 and High 400/ })).toBeInTheDocument();

    const [, file] = encounterFile(server);
    expect(validateDocument("encounter", file?.data)).toMatchObject({ ok: true });
    expect(file?.data).toMatchObject({
      name: "Sahuagin raiders",
      status: "ready",
      locationId: WRECK,
      monsters: [
        { monster: "srd-5.2:monster:sahuagin-warrior", count: 3 },
        { npcId: NPC_ID, count: 1 },
      ],
      treasure: [{ type: "coins", amount: 120, unit: "gp" }],
    });
  });

  it("shows ready encounters in play, those at the party's place first", async () => {
    const server = seed();
    const encounter = (id: string, name: string, fields: Record<string, unknown>) =>
      server.put(`${CAMPAIGN_DIR}/encounters/${id}.json`, {
        kind: "encounter", schemaVersion: 1, id, campaignId: CAMPAIGN_ID, name, visibility: "dm", createdAt: TS, updatedAt: TS, ...fields,
      }); // prettier-ignore
    encounter("01ARYZ6S41041061050R3GG28J", "Bandits on the road", { status: "ready", monsters: [{ id: "a", monster: "srd-5.2:monster:bandit", count: 4 }] });
    encounter(ENCOUNTER_ID, "Sahuagin raiders", { status: "ready", locationId: WRECK, monsters: [{ id: "b", monster: "srd-5.2:monster:sahuagin-warrior", count: 2 }] });
    encounter("01ARYZ6S41041061050R3GG28K", "Old fight", { status: "done", monsters: [] });
    server.put(`${CAMPAIGN_DIR}/sessions/${SESSION_ID}.json`, {
      kind: "session", schemaVersion: 1, id: SESSION_ID, campaignId: CAMPAIGN_ID, number: 1, name: "Session 1",
      startedAt: new Date(Date.now() - 60_000).toISOString(), visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    renderApp(`/sessions/${SESSION_ID}?mode=play`);

    const panel = await screen.findByRole("region", { name: "Ready encounters" });
    await vi.waitFor(() => expect(within(panel).getAllByRole("article")).toHaveLength(2));
    const [first, second] = within(panel).getAllByRole("article");
    expect(first).toHaveAccessibleName("Sahuagin raiders");
    expect(within(first as HTMLElement).getByText("Here")).toBeInTheDocument();
    await within(first as HTMLElement).findByText("Low"); // 200 XP for a budget of Low 200
    expect(second).toHaveAccessibleName("Bandits on the road");
    expect(within(second as HTMLElement).getByText(/4 Bandit/)).toBeInTheDocument();
    expect(within(panel).queryByText("Old fight")).not.toBeInTheDocument();
  });
});

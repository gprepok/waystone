import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../content/api";
import { clearRulesCache } from "../../content/rules";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const PLAYER_ID = "01ARYZ6S41041061050R3GG28C";
const MIRA = "01ARYZ6S41041061050R3GG28D";
const COAST = "01ARYZ6S41041061050R3GG28F";
const TOWN = "01ARYZ6S41041061050R3GG28G";
const LIGHTHOUSE = "01ARYZ6S41041061050R3GG28H";
const ENCOUNTER_ID = "01ARYZ6S41041061050R3GG28E";
const SESSION_ID = "01ARYZ6S41041061050R3GG28S";
const MAP_ID = "01ARYZ6S41041061050R3GG28M";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const CAMPAIGN_DIR = `${WORLD_DIR}/campaigns/crown-${CAMPAIGN_ID}`;
const CAMPAIGN_PATH = `${CAMPAIGN_DIR}/campaign.json`;
const SESSION_PATH = `${CAMPAIGN_DIR}/sessions/${SESSION_ID}.json`;
const TS = "2026-12-28T10:00:00.000Z";

function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(CAMPAIGN_PATH, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown", system: { id: "dnd5e", ruleset: "2024" },
    status: "active", visibility: "dm", partyLocationId: TOWN, clock: { day: 1, minutes: 480 }, createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/players/${PLAYER_ID}.json`, { kind: "player", schemaVersion: 1, id: PLAYER_ID, name: "Alex", active: true, createdAt: TS, updatedAt: TS });
  server.put(`${CAMPAIGN_DIR}/characters/${MIRA}.json`, {
    kind: "character", schemaVersion: 1, id: MIRA, campaignId: CAMPAIGN_ID, playerId: PLAYER_ID, name: "Mira", system: { id: "dnd5e", ruleset: "2024" },
    visibility: "dm", createdAt: TS, updatedAt: TS,
    build: { abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } }, classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }] },
  }); // prettier-ignore
  const location = (id: string, name: string, type: string, parentId?: string) =>
    server.put(`${WORLD_DIR}/entities/locations/${id}.json`, {
      kind: "location", schemaVersion: 1, id, worldId: WORLD_ID, name, type, ...(parentId ? { parentId } : {}), visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
  location(COAST, "The Saltmarsh Coast", "region");
  location(TOWN, "Gull's Rest", "town", COAST);
  location(LIGHTHOUSE, "The Old Lighthouse", "landmark", COAST);
  server.put(`${CAMPAIGN_DIR}/encounters/${ENCOUNTER_ID}.json`, {
    kind: "encounter", schemaVersion: 1, id: ENCOUNTER_ID, campaignId: CAMPAIGN_ID, name: "Sahuagin raiders", status: "ready",
    monsters: [{ id: "g", monster: "srd-5.2:monster:sahuagin-warrior", count: 2 }], visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  // The coast, 30 miles across: the town in the middle, the lighthouse 9 miles west, the raiders offshore.
  server.put(`${WORLD_DIR}/maps/${MAP_ID}.json`, {
    kind: "map", schemaVersion: 1, id: MAP_ID, worldId: WORLD_ID, name: "The coast", locationId: COAST, order: 0,
    picture: { asset: `${WORLD_DIR}/assets/01ARYZ6S41041061050R3GG28P.png`, width: 1000, height: 600 }, scale: { unit: "mi", width: 30 },
    pins: [
      { id: "town", x: 0.5, y: 0.5, visibility: "dm", link: { kind: "location", id: TOWN } },
      { id: "light", x: 0.2, y: 0.5, visibility: "dm", link: { kind: "location", id: LIGHTHOUSE } },
      { id: "raid", x: 0.7, y: 0.3, visibility: "dm", link: { kind: "encounter", id: ENCOUNTER_ID } },
    ],
    visibility: "dm", createdAt: TS, updatedAt: TS,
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

const miniMap = async () => {
  const map = await screen.findByRole("region", { name: "Map · The coast" });
  await within(map).findByRole("img", { name: "The party" });
  await within(map).findByRole("button", { name: /^The Old Lighthouse/ });
  return map;
};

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

describe("the mini map in Play", () => {
  it("shows the party on the map of where they are, and moves them from a pin", async () => {
    const server = seed();
    renderApp(`/sessions/${SESSION_ID}?mode=play`);
    const map = await miniMap();
    await screen.findByRole("heading", { name: "Gull's Rest" }); // the scene panel, ready to move the party
    fireEvent.click(within(map).getByRole("button", { name: /^The Old Lighthouse/ }));
    fireEvent.click(within(map).getByRole("button", { name: "Move the party here" }));
    await vi.waitFor(() => expect(server.files.get(CAMPAIGN_PATH)?.data.partyLocationId).toBe(LIGHTHOUSE));
    await vi.waitFor(() => expect(server.events.find((e) => e.type === "scene.enter")?.data).toMatchObject({ locationId: LIGHTHOUSE, from: TOWN }));
  });

  it("starts an encounter's fight from its pin", async () => {
    const server = seed();
    renderApp(`/sessions/${SESSION_ID}?mode=play`);
    const map = await miniMap();
    await screen.findByRole("button", { name: "Start fight: Sahuagin raiders" }); // the encounters panel, ready
    fireEvent.click(within(map).getByRole("button", { name: /^Sahuagin raiders/ }));
    fireEvent.click(within(map).getByRole("button", { name: "Start fight" }));
    await vi.waitFor(() => expect(server.files.get(SESSION_PATH)?.data.fight).toMatchObject({ name: "Sahuagin raiders", encounterId: ENCOUNTER_ID }));
  });

  it("travels to a place: the clock moves by the time it takes, and the party goes there", async () => {
    const server = seed();
    renderApp(`/sessions/${SESSION_ID}?mode=play`);
    const map = await miniMap();
    await screen.findByRole("heading", { name: "Gull's Rest" });
    fireEvent.click(within(map).getByRole("button", { name: "Travel" }));
    fireEvent.click(within(map).getByRole("button", { name: /^The Old Lighthouse/ }));
    // 0.3 of 30 miles: 9 miles, 3 hours at a normal pace.
    expect(await within(map).findByRole("status")).toHaveTextContent("9 mi, 3 hours on the road");
    fireEvent.click(within(map).getByRole("button", { name: /Fast/ }));
    expect(within(map).getByRole("status")).toHaveTextContent("9 mi, 2 h 20 min on the road");
    fireEvent.click(within(map).getByRole("button", { name: /Normal/ }));
    fireEvent.click(within(map).getByRole("button", { name: "Travel there" }));
    await vi.waitFor(() => expect(server.files.get(CAMPAIGN_PATH)?.data.clock).toEqual({ day: 1, minutes: 660 }));
    await vi.waitFor(() => expect(server.files.get(CAMPAIGN_PATH)?.data.partyLocationId).toBe(LIGHTHOUSE));
    expect(server.events.find((e) => e.type === "travel")?.data).toMatchObject({ to: "The Old Lighthouse", locationId: LIGHTHOUSE, unit: "mi", pace: "normal", minutes: 180 });
    expect(await screen.findByText("The party travelled to The Old Lighthouse")).toBeInTheDocument();
  });
});

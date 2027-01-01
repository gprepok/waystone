import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
const TRAP = "01ARYZ6S41041061050R3GG28E";
const INN = "01ARYZ6S41041061050R3GG28H";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const CAMPAIGN_DIR = `${WORLD_DIR}/campaigns/crown-${CAMPAIGN_ID}`;
const SESSION_PATH = `${CAMPAIGN_DIR}/sessions/${SESSION_ID}.json`;
const TRAP_PATH = `${CAMPAIGN_DIR}/encounters/${TRAP}.json`;
const TS = "2026-12-27T10:00:00.000Z";

/** A running session; the party is at the inn; a trap with treasure and XP, and no monsters, is ready. */
function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/campaign.json`, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown", partyLocationId: INN,
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/players/${PLAYER_ID}.json`, {
    kind: "player", schemaVersion: 1, id: PLAYER_ID, name: "Alex", active: true, createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/characters/${MIRA}.json`, {
    kind: "character", schemaVersion: 1, id: MIRA, campaignId: CAMPAIGN_ID, playerId: PLAYER_ID, name: "Mira",
    system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
    build: { abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } }, classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }] },
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/locations/${INN}.json`, {
    kind: "location", schemaVersion: 1, id: INN, worldId: WORLD_ID, name: "The Drowned Anchor", type: "building", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(TRAP_PATH, {
    kind: "encounter", schemaVersion: 1, id: TRAP, campaignId: CAMPAIGN_ID, name: "The shrine's trap", status: "ready", monsters: [], xp: 100,
    treasure: [{ id: "gp", type: "coins", amount: 60, unit: "gp", visibility: "dm" }], visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(SESSION_PATH, {
    kind: "session", schemaVersion: 1, id: SESSION_ID, campaignId: CAMPAIGN_ID, number: 1, name: "Session 1",
    startedAt: new Date(Date.now() - 60_000).toISOString(), visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  cleanup();
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const encounters = (server: ReturnType<typeof fakeServer>) =>
  [...server.files.entries()].filter(([p]) => p.startsWith(`${CAMPAIGN_DIR}/encounters/`)).map(([, f]) => f.data);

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

describe("loot from encounters", () => {
  it("resolves an encounter without a fight, records loot found, and shares both out in wrap-up", async () => {
    const server = seed();
    renderApp(`/sessions/${SESSION_ID}?mode=play`);

    // The trap: no fight, so Resolve rather than Start fight.
    const panel = await screen.findByRole("region", { name: "Ready encounters" });
    const trap = await within(panel).findByRole("article", { name: "The shrine's trap" });
    expect(within(trap).getByText("No fight")).toBeInTheDocument();
    expect(within(trap).queryByRole("button", { name: /Start fight/ })).not.toBeInTheDocument();
    fireEvent.click(within(trap).getByRole("button", { name: "Resolve The shrine's trap" }));
    expect(within(trap).getByText("Its treasure and 100 XP go to wrap-up")).toBeInTheDocument();
    fireEvent.click(within(trap).getByRole("button", { name: "Done" }));
    await vi.waitFor(() => expect(server.files.get(TRAP_PATH)?.data).toMatchObject({ status: "done", outcome: { result: "resolved", sessionId: SESSION_ID } }));
    expect(validateDocument("encounter", server.files.get(TRAP_PATH)?.data)).toMatchObject({ ok: true });

    // Found loot, from the action bar: saved as an encounter at the party's place.
    fireEvent.click(screen.getByRole("button", { name: /Found loot/ }));
    const dialog = await screen.findByRole("dialog", { name: "Found loot" });
    expect(await within(dialog).findByLabelText("Where")).toHaveValue(INN);
    fireEvent.click(within(dialog).getByRole("button", { name: "Coins" }));
    fireEvent.change(within(dialog).getByLabelText("Amount"), { target: { value: "35" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Something else" }));
    fireEvent.change(within(dialog).getAllByLabelText("Reward").find((el) => el.tagName === "INPUT")!, { target: { value: "A smuggler's ledger" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save to share out later" }));
    await vi.waitFor(() => expect(encounters(server).find((e) => e.found)).toBeDefined());
    const found = encounters(server).find((e) => e.found)!;
    expect(found).toMatchObject({ name: "Found at The Drowned Anchor", status: "done", locationId: INN, outcome: { result: "found", sessionId: SESSION_ID } });
    expect(validateDocument("encounter", found)).toMatchObject({ ok: true });

    // Wrap-up: both encounters' treasure to share out, the trap's XP with the rest, and the recap.
    renderApp(`/sessions/${SESSION_ID}?mode=wrapup`);
    const loot = await screen.findByRole("region", { name: "Loot to share out" });
    expect(await within(loot).findByText("Resolved · The shrine's trap")).toBeInTheDocument();
    expect(within(loot).getAllByText("Found · Found at The Drowned Anchor")).toHaveLength(2);
    expect(within(loot).getByText("A smuggler's ledger")).toBeInTheDocument();
    const xp = screen.getByRole("region", { name: "Experience" });
    expect(within(xp).getByText("Resolved: The shrine's trap")).toBeInTheDocument();
    const recap = screen.getByRole("region", { name: "Recap" });
    fireEvent.click(within(recap).getByRole("button", { name: "Draft from the log" }));
    expect((within(recap).getByLabelText("Recap") as HTMLTextAreaElement).value).toContain(
      `They got past The shrine's trap. At @[The Drowned Anchor](location:${INN}) they found 35 gp, A smuggler's ledger.`,
    );

    // The encounter's page says how and when it ended; the campaign lists it under Done.
    renderApp(`/encounters/${TRAP}`);
    expect(await screen.findByText("Resolved in")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Session 1" })).toHaveAttribute("href", expect.stringContaining(`/sessions/${SESSION_ID}`));
    expect(screen.getByText(/resolved in Play, not fought/)).toBeInTheDocument();
    renderApp(`/campaigns/${CAMPAIGN_ID}?tab=encounters`);
    const done = await screen.findByRole("region", { name: "Done" });
    expect(within(done).getByText("Found at The Drowned Anchor")).toBeInTheDocument();
    expect(within(done).getByText("Found")).toBeInTheDocument();
  });

  it("sets the XP for resolving an encounter", async () => {
    const server = seed();
    renderApp(`/encounters/${TRAP}?edit=1`);
    const xp = await screen.findByLabelText("XP for resolving it");
    expect(xp).toHaveValue(100);
    fireEvent.change(xp, { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(server.files.get(TRAP_PATH)?.data.xp).toBe(150));
  });
});

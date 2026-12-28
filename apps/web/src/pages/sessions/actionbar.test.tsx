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
const INN = "01ARYZ6S41041061050R3GG28H";
const SESSION_ID = "01ARYZ6S41041061050R3GG28S";
const ENCOUNTER_ID = "01ARYZ6S41041061050R3GG28E";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const CAMPAIGN_DIR = `${WORLD_DIR}/campaigns/crown-${CAMPAIGN_ID}`;
const CAMPAIGN_PATH = `${CAMPAIGN_DIR}/campaign.json`;
const SESSION_PATH = `${CAMPAIGN_DIR}/sessions/${SESSION_ID}.json`;
const TS = "2026-12-27T10:00:00.000Z";

function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(CAMPAIGN_PATH, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", clock: { day: 1, minutes: 480 }, createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/players/${PLAYER_ID}.json`, {
    kind: "player", schemaVersion: 1, id: PLAYER_ID, name: "Alex", active: true, createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/characters/${MIRA}.json`, {
    kind: "character", schemaVersion: 1, id: MIRA, campaignId: CAMPAIGN_ID, playerId: PLAYER_ID, name: "Mira",
    system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
    build: {
      abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
      classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }],
    },
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/locations/${INN}.json`, {
    kind: "location", schemaVersion: 1, id: INN, worldId: WORLD_ID, name: "The Drowned Anchor", type: "building", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/encounters/${ENCOUNTER_ID}.json`, {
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

/** A key pressed with the keyboard nowhere in particular. */
const press = (key: string) => fireEvent.keyDown(document.body, { key });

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

describe("the action bar", () => {
  it("passes time, opens the note, moves the party and runs the fight from the keyboard", async () => {
    const server = seed();
    renderApp(`/sessions/${SESSION_ID}?mode=play`);
    const bar = await screen.findByRole("navigation", { name: "Actions" });
    await vi.waitFor(() => expect(within(bar).getByRole("button", { name: /\+1 hour/ })).toBeInTheDocument());
    await screen.findByRole("button", { name: "Start fight: Sahuagin raiders" }); // the panels are ready

    // 6: an hour passes.
    press("6");
    await vi.waitFor(() => expect(server.files.get(CAMPAIGN_PATH)?.data.clock).toEqual({ day: 1, minutes: 540 }));
    await vi.waitFor(() => expect(server.events.find((e) => e.type === "time.advance")?.data).toMatchObject({ minutes: 60 }));

    // 3: the quick note, ready to type. Keys typed in a field are just text.
    press("3");
    const note = screen.getByLabelText("Quick note");
    await vi.waitFor(() => expect(note).toHaveFocus());
    fireEvent.keyDown(note, { key: "6" });
    expect(server.events.filter((e) => e.type === "time.advance")).toHaveLength(1);
    note.blur();

    // 5: where to move the party.
    press("5");
    await vi.waitFor(() => expect(screen.getByLabelText("Move the party to")).toHaveFocus());

    // 4: with no fight, the encounters to start; then the fight's next turn.
    press("4");
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Start fight: Sahuagin raiders" })).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Start fight: Sahuagin raiders" }));
    fireEvent.change(await screen.findByLabelText("Initiative: Mira"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Begin round 1" }));
    await screen.findByRole("region", { name: "Round 1" });
    // The fight panel itself running the round (the log's "Round 1" shows first).
    await vi.waitFor(() => expect(document.getElementById("fight-initiative")).toBeNull());
    expect(within(bar).getByRole("button", { name: /Next turn/ })).toBeInTheDocument();
    const turn = () => (server.files.get(SESSION_PATH)?.data.fight as { turn?: string; combatants: { id: string; characterId?: string }[] } | undefined);
    await vi.waitFor(() => expect(turn()?.combatants.find((c) => c.id === turn()?.turn)?.characterId).toBe(MIRA));
    press("4");
    await vi.waitFor(() => expect(turn()?.combatants.find((c) => c.id === turn()?.turn)?.characterId).toBeUndefined());
  });

  it("rolls in secret, out of the dice tray, and logs it marked secret", async () => {
    const server = seed();
    renderApp(`/sessions/${SESSION_ID}?mode=play`);
    // The keys are tried in the first test; here the bar's buttons (no race with its key listener).
    const bar = await screen.findByRole("navigation", { name: "Actions" });
    fireEvent.click(within(bar).getByRole("button", { name: /Secret roll/ }));
    const secret = await screen.findByRole("region", { name: "Secret roll" });
    fireEvent.change(within(secret).getByLabelText("For (optional)"), { target: { value: "Cultists' Stealth" } });
    fireEvent.click(within(secret).getByRole("button", { name: "Roll" }));
    expect(await within(secret).findByRole("status")).toHaveTextContent(/^\d+/);
    await vi.waitFor(() => expect(server.events.find((e) => e.type === "roll")?.data).toMatchObject({ label: "Cultists' Stealth", expression: "1d20", secret: true }));

    // The tray (which the table may see) doesn't show it.
    press("Escape");
    fireEvent.click(within(bar).getByRole("button", { name: /^1\s*Roll$/ }));
    const tray = await screen.findByRole("dialog", { name: "Dice" });
    await vi.waitFor(() => expect(within(tray).getByText("No rolls yet.", { exact: false })).toBeInTheDocument());
    expect(within(tray).queryByText("Cultists' Stealth")).not.toBeInTheDocument();
  });

  it("looks up a rule without leaving the table", async () => {
    seed();
    renderApp(`/sessions/${SESSION_ID}?mode=play`);
    const bar = await screen.findByRole("navigation", { name: "Actions" });
    fireEvent.click(within(bar).getByRole("button", { name: /Rules/ }));
    const dialog = await screen.findByRole("dialog", { name: "Rules lookup" });
    fireEvent.change(within(dialog).getByLabelText("Search"), { target: { value: "grappled" } });
    // The compendium's index and rules are large: under a full parallel run they take a while to load.
    fireEvent.click(await within(dialog).findByRole("button", { name: /^Grappled/ }, { timeout: 10_000 }));
    const rule = await within(dialog).findByRole("article", { name: "Grappled" }, { timeout: 10_000 });
    expect(within(rule).getByText(/Speed 0/)).toBeInTheDocument();
  });
});

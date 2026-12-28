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
const PLAYER_2 = "01ARYZ6S41041061050R3GG28E";
const CHARACTER_ID = "01ARYZ6S41041061050R3GG28D";
const CHARACTER_2 = "01ARYZ6S41041061050R3GG28F";
const SESSION_ID = "01ARYZ6S41041061050R3GG28S";
const CAMPAIGN_DIR = `worlds/sunken-${WORLD_ID}/campaigns/crown-${CAMPAIGN_ID}`;
const CHARACTER_PATH = `${CAMPAIGN_DIR}/characters/${CHARACTER_ID}.json`;
const SESSION_PATH = `${CAMPAIGN_DIR}/sessions/${SESSION_ID}.json`;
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
  return server;
}

const wizard = (id: string, name: string, playerId: string) => ({
  kind: "character", schemaVersion: 1, id, campaignId: CAMPAIGN_ID, playerId, name,
  system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
  build: {
    abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
    classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }],
  },
}); // prettier-ignore

/** A campaign with two players and their characters, and a session that's running. */
function seedRunning() {
  const server = seed();
  server.put(`${CAMPAIGN_DIR}/players/${PLAYER_2}.json`, {
    kind: "player", schemaVersion: 1, id: PLAYER_2, name: "Bea", active: true, createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(CHARACTER_PATH, wizard(CHARACTER_ID, "Bryn", PLAYER_ID));
  server.put(`${CAMPAIGN_DIR}/characters/${CHARACTER_2}.json`, wizard(CHARACTER_2, "Sella", PLAYER_2));
  server.put(SESSION_PATH, {
    kind: "session", schemaVersion: 1, id: SESSION_ID, campaignId: CAMPAIGN_ID, number: 2, name: "Session 2",
    startedAt: new Date(Date.now() - 60_000).toISOString(), visibility: "players", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const sessionFile = (server: ReturnType<typeof fakeServer>) => [...server.files.entries()].find(([p]) => p.startsWith(`${CAMPAIGN_DIR}/sessions/`));
const tab = (name: string) => screen.getByRole("tab", { name });

/** Roll one die from the dice tray. */
async function rollD6(face: number) {
  vi.spyOn(crypto, "getRandomValues").mockImplementation(((array: Uint32Array) => {
    array[0] = face - 1;
    return array;
  }) as unknown as typeof crypto.getRandomValues);
  const tray =
    screen.queryByRole("dialog", { name: "Dice" }) ??
    (fireEvent.click(screen.getByRole("button", { name: "Dice", pressed: false })), await screen.findByRole("dialog", { name: "Dice" }));
  await within(tray).findByRole("option", { name: "The Drowned Crown" });
  fireEvent.click(within(tray).getByRole("button", { name: "Roll a d6" }));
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

describe("sessions", () => {
  it("prepares, plays and wraps up a session, logging what happened between start and end", async () => {
    const server = seed();
    renderApp(`/campaigns/${CAMPAIGN_ID}?tab=sessions`);
    const create = await screen.findByRole("button", { name: "New session" });
    await vi.waitFor(() => expect(create).toBeEnabled()); // once the campaign's sessions are loaded (for the number)
    fireEvent.click(create);
    expect(await screen.findByRole("heading", { name: "Session 1", level: 1 })).toBeInTheDocument();
    const [, file] = sessionFile(server)!;
    expect(validateDocument("session", file.data)).toMatchObject({ ok: true });
    expect(file.data).toMatchObject({ number: 1, name: "Session 1", visibility: "players" });
    // A planned session opens in Prepare; Play waits for the start.
    expect(tab("Prepare")).toHaveAttribute("aria-selected", "true");
    fireEvent.click(tab("Play"));
    expect(await screen.findByText(/Start the session when the game begins/)).toBeInTheDocument();

    await rollD6(2); // before it starts: not in its log
    await vi.waitFor(() => expect(server.events).toHaveLength(1));
    fireEvent.click(screen.getAllByRole("button", { name: "Start session" })[0] as HTMLElement);
    await vi.waitFor(() => expect(tab("Play")).toHaveAttribute("aria-selected", "true"));
    await rollD6(5);
    const log = await screen.findByRole("list", { name: "Session log" });
    await vi.waitFor(() => expect(within(log).getAllByRole("listitem")).toHaveLength(1));
    expect(within(log).getByText("1d6 = 5")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "End session" }));
    await vi.waitFor(() => expect(tab("Wrap-up")).toHaveAttribute("aria-selected", "true"));
    expect(await screen.findByText("Played")).toBeInTheDocument();
    await rollD6(3); // after it ended: not in its log either
    await vi.waitFor(() => expect(server.events).toHaveLength(3));
    expect(within(await screen.findByRole("list", { name: "Session log" })).getAllByRole("listitem")).toHaveLength(1);
    expect(sessionFile(server)![1].data).toMatchObject({ startedAt: expect.any(String), endedAt: expect.any(String) });
  });

  it("records attendance, a recap with mentions and DM notes", async () => {
    const server = seed();
    server.put(SESSION_PATH, {
      kind: "session", schemaVersion: 1, id: SESSION_ID, campaignId: CAMPAIGN_ID, number: 4, name: "Session 4", date: "2026-12-27",
      visibility: "players", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    renderApp(`/sessions/${SESSION_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Into the Vaults" } });
    fireEvent.click(await screen.findByLabelText("Alex"));
    fireEvent.change(screen.getByLabelText("Recap"), { target: { value: "The party met @[The Drowned Crown](campaign:01ARYZ6S41041061050R3GG28B)." } });
    fireEvent.change(screen.getByLabelText("DM notes"), { target: { value: "The mayor is the villain." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(server.files.get(SESSION_PATH)?.data).toMatchObject({
        name: "Into the Vaults",
        attendance: [PLAYER_ID],
        recap: "The party met @[The Drowned Crown](campaign:01ARYZ6S41041061050R3GG28B).",
        dmNotes: "The mayor is the villain.",
      }),
    );
    await screen.findByRole("button", { name: "Edit" }); // back on the session's page, in Prepare
    expect(await screen.findByText("Coming: Alex", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("The mayor is the villain.")).toBeInTheDocument();
    fireEvent.click(tab("Wrap-up"));
    await vi.waitFor(() => expect(screen.getAllByRole("link", { name: "The Drowned Crown" }).length).toBeGreaterThan(1)); // the way back, and the recap's mention
  });

  it("shows the previous session's recap when preparing the next", async () => {
    const server = seed();
    server.put(`${CAMPAIGN_DIR}/sessions/01ARYZ6S41041061050R3GG28T.json`, {
      kind: "session", schemaVersion: 1, id: "01ARYZ6S41041061050R3GG28T", campaignId: CAMPAIGN_ID, number: 1, name: "Session 1: Arrival",
      recap: "They met Captain Vex.", visibility: "players", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    server.put(SESSION_PATH, {
      kind: "session", schemaVersion: 1, id: SESSION_ID, campaignId: CAMPAIGN_ID, number: 2, name: "Session 2", visibility: "players", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    renderApp(`/sessions/${SESSION_ID}`);
    expect(await screen.findByRole("heading", { name: "Last time · Session 1: Arrival" })).toBeInTheDocument();
    expect(screen.getByText("They met Captain Vex.")).toBeInTheDocument();
  });
});

describe("Play mode", () => {
  it("shows the party, with quick actions that write to the sheet and the log", async () => {
    const server = seedRunning();
    renderApp(`/sessions/${SESSION_ID}`);
    // Wizard 1: d6 6 + Con 2.
    const frame = await screen.findByRole("button", { name: /Bryn/, pressed: true });
    expect(within(frame).getByLabelText("8 of 8 Hit Points")).toBeInTheDocument();
    expect(within(frame).getByText("Alex", { exact: false })).toBeInTheDocument();

    const actions = screen.getByRole("region", { name: "Quick actions for Bryn" });
    fireEvent.change(within(actions).getByLabelText("Amount"), { target: { value: "3" } });
    fireEvent.click(within(actions).getByRole("button", { name: "Damage" }));
    await vi.waitFor(() => expect(server.files.get(CHARACTER_PATH)?.data.state).toEqual({ hitPoints: 5 }));
    expect(await within(frame).findByLabelText("5 of 8 Hit Points")).toBeInTheDocument();

    fireEvent.click(within(actions).getByRole("button", { name: "Conditions" }));
    fireEvent.click(within(actions).getByRole("button", { name: "Poisoned" }));
    await vi.waitFor(() => expect(server.files.get(CHARACTER_PATH)?.data.state).toMatchObject({ conditions: ["Poisoned"] }));
    fireEvent.click(within(actions).getByRole("button", { name: "Give Inspiration" }));
    await vi.waitFor(() => expect(server.files.get(CHARACTER_PATH)?.data.state).toMatchObject({ heroicInspiration: true }));
    fireEvent.change(within(actions).getByLabelText("Concentration"), { target: { value: "Shield of Faith" } });
    fireEvent.click(within(actions).getByRole("button", { name: "Concentrate" }));
    await vi.waitFor(() => expect(server.files.get(CHARACTER_PATH)?.data.state).toMatchObject({ concentration: "Shield of Faith" }));
    expect(await within(frame).findByText("Concentrating: Shield of Faith")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Quick note"), { target: { value: "Alex suspects the mayor" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    const log = await screen.findByRole("list", { name: "Session log" });
    await vi.waitFor(() =>
      expect(within(log).getAllByRole("listitem").map((li) => li.textContent?.replace(/^\d\d?:\d\d(\s?[AP]M)?/, ""))).toEqual([
        "Alex suspects the mayor",
        "Bryn concentrates on Shield of Faith",
        "Bryn gains Heroic Inspiration",
        "Bryn is Poisoned",
        "Bryn takes 3 damageHP 5",
      ]),
    );
    expect(server.events.every((e) => e.stream === CAMPAIGN_DIR && e.data.sessionId === SESSION_ID)).toBe(true);
    // The filters narrow it down.
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));
    expect(within(screen.getByRole("list", { name: "Session log" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("marks players here or away", async () => {
    const server = seedRunning();
    renderApp(`/sessions/${SESSION_ID}`);
    await screen.findByRole("button", { name: /Bryn/, pressed: true });
    expect(screen.getByText("Party · 2 of 2 here")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("region", { name: "Quick actions for Bryn" })).getByRole("button", { name: "Mark away" }));
    await vi.waitFor(() => expect(server.files.get(SESSION_PATH)?.data.attendance).toEqual([PLAYER_2]));
    expect(await screen.findByText("Party · 1 of 2 here")).toBeInTheDocument();
    // The last one here can't be marked away: no attendance means everyone.
    fireEvent.click(screen.getByRole("button", { name: /Sella/ }));
    expect(within(screen.getByRole("region", { name: "Quick actions for Sella" })).getByRole("button", { name: "Mark away" })).toBeDisabled();
  });

  it("goes full screen, and back", async () => {
    seedRunning();
    const requestFullscreen = vi.fn(() => Promise.resolve());
    Object.defineProperty(document.documentElement, "requestFullscreen", { value: requestFullscreen, configurable: true });
    const router = renderApp(`/sessions/${SESSION_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Full screen" }));
    const full = await screen.findByRole("region", { name: "Session 2: full screen" });
    expect(requestFullscreen).toHaveBeenCalled();
    expect(within(full).getByRole("button", { name: /Bryn/ })).toBeInTheDocument(); // the dashboard, over the whole window
    expect(router.state.location.search).toEqual({ full: "1" });
    fireEvent.click(within(full).getByRole("button", { name: "Exit full screen" }));
    await vi.waitFor(() => expect(screen.queryByRole("region", { name: "Session 2: full screen" })).not.toBeInTheDocument());
    expect(router.state.location.search).toEqual({});
    Reflect.deleteProperty(document.documentElement, "requestFullscreen");
  });

  it("moves the party, reads the scene and finds clues", async () => {
    const server = seedRunning();
    const WORLD_DIR = `worlds/sunken-${WORLD_ID}/entities`;
    const place = (id: string, name: string, type: string, extra: object = {}) =>
      server.put(`${WORLD_DIR}/locations/${id}.json`, { kind: "location", schemaVersion: 1, id, worldId: WORLD_ID, name, type, visibility: "dm", createdAt: TS, updatedAt: TS, ...extra });
    const CITY = "01ARYZ6S41041061050R3GG2L1";
    const INN = "01ARYZ6S41041061050R3GG2L2";
    const TOWER = "01ARYZ6S41041061050R3GG2L3";
    const VEX = "01ARYZ6S41041061050R3GG2N1";
    place(CITY, "Saltmarsh", "city");
    place(INN, "The Leaky Lantern", "building", { parentId: CITY, readAloud: "Fog presses against the windows." });
    place(TOWER, "The Old Lighthouse", "landmark", { parentId: CITY });
    server.put(`${WORLD_DIR}/npcs/${VEX}.json`, {
      kind: "npc", schemaVersion: 1, id: VEX, worldId: WORLD_ID, name: "Captain Vex", category: "npc", locationId: INN, attitude: "indifferent",
      visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    const campaignPath = `${CAMPAIGN_DIR}/campaign.json`;
    server.put(campaignPath, { ...server.files.get(campaignPath)!.data, involves: { locations: [INN] } });
    renderApp(`/sessions/${SESSION_ID}`);

    expect(await screen.findByRole("heading", { name: "Where is the party?" })).toBeInTheDocument();
    fireEvent.click(within(await screen.findByRole("group", { name: "This campaign's places" })).getByRole("button", { name: "The Leaky Lantern" }));
    await vi.waitFor(() => expect(server.files.get(campaignPath)?.data.partyLocationId).toBe(INN));
    expect(await screen.findByRole("heading", { name: "The Leaky Lantern" })).toBeInTheDocument();
    expect(screen.getByText("Saltmarsh", { selector: "p" })).toBeInTheDocument(); // where it is
    expect(screen.getByText("Fog presses against the windows.")).toBeInTheDocument();

    // Who's here: their attitude changes, and meeting them is logged.
    fireEvent.change(screen.getByLabelText("Captain Vex's attitude"), { target: { value: "friendly" } });
    await vi.waitFor(() => expect(server.files.get(`${WORLD_DIR}/npcs/${VEX}.json`)?.data.attitude).toBe("friendly"));
    fireEvent.click(screen.getByRole("button", { name: "Met" }));

    // A clue only found here, then found.
    fireEvent.change(screen.getByLabelText("A secret or clue"), { target: { value: "The note is on smugglers' paper" } });
    fireEvent.click(screen.getByRole("button", { name: "Add clue" }));
    await vi.waitFor(() =>
      expect(server.files.get(campaignPath)?.data.secrets).toEqual([{ id: expect.any(String), text: "The note is on smugglers' paper", found: false, locationId: INN }]),
    );
    fireEvent.click(await screen.findByLabelText("The note is on smugglers' paper"));
    await vi.waitFor(() => expect(server.files.get(campaignPath)?.data.secrets).toMatchObject([{ found: true }]));

    // Next door, through the picker; the inn's clue stays at the inn.
    expect(within(screen.getByRole("group", { name: "Nearby" })).getAllByRole("button").map((b) => b.textContent)).toEqual(["Saltmarsh", "The Old Lighthouse"]);
    fireEvent.click(screen.getByRole("button", { name: "Move the party" }));
    fireEvent.change(screen.getByLabelText("Move the party to"), { target: { value: TOWER } });
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(await screen.findByRole("heading", { name: "The Old Lighthouse" })).toBeInTheDocument();
    expect(screen.queryByLabelText("The note is on smugglers' paper")).not.toBeInTheDocument();

    const log = screen.getByRole("list", { name: "Session log" });
    await vi.waitFor(() =>
      expect(within(log).getAllByRole("listitem").map((li) => li.textContent?.replace(/^\d\d?:\d\d(\s?[AP]M)?/, ""))).toEqual([
        "The party entered The Old Lighthouse",
        "Found: The note is on smugglers' paper",
        "Met Captain Vex",
        "Captain Vex is now Friendly",
        "The party entered The Leaky Lantern",
      ]),
    );
  });

  it("takes on quests, ticks objectives and completes them", async () => {
    const server = seedRunning();
    const quest = (id: string, name: string, status: string, extra: object = {}) =>
      server.put(`${CAMPAIGN_DIR}/quests/${id}.json`, { kind: "quest", schemaVersion: 1, id, campaignId: CAMPAIGN_ID, name, status, visibility: "players", createdAt: TS, updatedAt: TS, ...extra });
    const FOG = "01ARYZ6S41041061050R3GG2Q1";
    const CROWN = "01ARYZ6S41041061050R3GG2Q2";
    quest(FOG, "Into the Fog", "active", {
      objectives: [
        { id: "who", text: "Find who left the note", done: false, visibility: "players" },
        { id: "lamp", text: "Learn who lights the lamp", done: false, visibility: "dm" },
      ],
    });
    quest(CROWN, "The Drowned Crown", "rumoured", { summary: "Vex mentions a crown" });
    renderApp(`/sessions/${SESSION_ID}`);

    const fog = await screen.findByRole("article", { name: "Into the Fog" });
    expect(within(fog).getByText("Secret")).toBeInTheDocument(); // the DM-only objective is marked
    fireEvent.click(within(fog).getByLabelText(/Find who left the note/));
    await vi.waitFor(() => expect(server.files.get(`${CAMPAIGN_DIR}/quests/${FOG}.json`)?.data.objectives).toMatchObject([{ id: "who", done: true }, { id: "lamp", done: false }]));

    fireEvent.click(screen.getByRole("button", { name: "Activate The Drowned Crown" }));
    await vi.waitFor(() => expect(server.files.get(`${CAMPAIGN_DIR}/quests/${CROWN}.json`)?.data.status).toBe("active"));
    expect(await screen.findByRole("article", { name: "The Drowned Crown" })).toBeInTheDocument();

    fireEvent.click(within(screen.getByRole("article", { name: "Into the Fog" })).getByRole("button", { name: "Complete" }));
    await vi.waitFor(() => expect(server.files.get(`${CAMPAIGN_DIR}/quests/${FOG}.json`)?.data.status).toBe("completed"));
    await vi.waitFor(() => expect(screen.queryByRole("article", { name: "Into the Fog" })).not.toBeInTheDocument());

    const log = screen.getByRole("list", { name: "Session log" });
    await vi.waitFor(() =>
      expect(within(log).getAllByRole("listitem").map((li) => li.textContent?.replace(/^\d\d?:\d\d(\s?[AP]M)?/, ""))).toEqual([
        "Quest completed: Into the Fog",
        "Quest taken on: The Drowned Crown",
        "Done: Find who left the note (Into the Fog)",
      ]),
    );
  });

  it("lets time pass, sets the weather, and rests the party", async () => {
    const server = seedRunning();
    const campaignPath = `${CAMPAIGN_DIR}/campaign.json`;
    const bryn = server.files.get(CHARACTER_PATH)!.data;
    server.put(CHARACTER_PATH, { ...bryn, state: { hitPoints: 2, spellSlotsSpent: { "1": 1 }, heroicInspiration: true, concentration: "Shield" } });
    renderApp(`/sessions/${SESSION_ID}`);

    // A clock that was never set starts on day 1 at 08:00.
    const world = await screen.findByRole("region", { name: "Day 1" });
    expect(within(world).getByLabelText("It is 08:00")).toBeInTheDocument();
    fireEvent.click(within(world).getByRole("button", { name: "+1 hour" }));
    await vi.waitFor(() => expect(server.files.get(campaignPath)?.data.clock).toEqual({ day: 1, minutes: 9 * 60 }));
    fireEvent.change(within(world).getByLabelText("Weather"), { target: { value: "Fog" } });
    await vi.waitFor(() => expect(server.files.get(campaignPath)?.data.clock).toEqual({ day: 1, minutes: 9 * 60, weather: "Fog" }));

    // Short rest: Bryn spends a d6 (rolled 4, Con +2) and the hour passes.
    vi.spyOn(crypto, "getRandomValues").mockImplementation(((array: Uint32Array) => {
      array[0] = 3;
      return array;
    }) as unknown as typeof crypto.getRandomValues);
    fireEvent.click(within(world).getByRole("button", { name: "Short rest" }));
    fireEvent.click(within(world).getByRole("button", { name: "Bryn: spend a d6 (1 left)" }));
    // 2 + 6 is the maximum of 8: full Hit Points aren't stored.
    await vi.waitFor(() => expect(server.files.get(CHARACTER_PATH)?.data.state).toEqual({ spellSlotsSpent: { "1": 1 }, heroicInspiration: true, concentration: "Shield", hitDiceSpent: { "6": 1 } }));
    fireEvent.click(within(world).getByRole("button", { name: "Finish the rest (+1 hour)" }));
    await vi.waitFor(() => expect(server.files.get(campaignPath)?.data.clock).toMatchObject({ minutes: 10 * 60 }));

    // Long rest: 8 hours, everything back but Heroic Inspiration stays.
    fireEvent.click(within(world).getByRole("button", { name: "Long rest" }));
    fireEvent.click(within(world).getByRole("button", { name: "Rest" }));
    await vi.waitFor(() => expect(server.files.get(CHARACTER_PATH)?.data.state).toEqual({ heroicInspiration: true }));
    await vi.waitFor(() => expect(server.files.get(campaignPath)?.data.clock).toEqual({ day: 1, minutes: 18 * 60, weather: "Fog" }));

    const log = screen.getByRole("list", { name: "Session log" });
    await vi.waitFor(() =>
      expect(within(log).getAllByRole("listitem").map((li) => li.textContent?.replace(/^\d\d?:\d\d(\s?[AP]M)?/, ""))).toEqual([
        "Long rest (8 hours)",
        "Short rest (1 hour)",
        "Bryn spends a d6 Hit Point Die and heals 6",
        "Bryn: Hit Point Die1d6 + 2 = 6",
        "The weather turns: Fog",
        "Time passes: Day 1, 09:00",
      ]),
    );
  });
});

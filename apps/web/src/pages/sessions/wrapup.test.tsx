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
const ALEX = "01ARYZ6S41041061050R3GG28C";
const BEA = "01ARYZ6S41041061050R3GG28P";
const MIRA = "01ARYZ6S41041061050R3GG28D";
const TOBIN = "01ARYZ6S41041061050R3GG28F";
const INN = "01ARYZ6S41041061050R3GG28H";
const VEX = "01ARYZ6S41041061050R3GG28G";
const ENCOUNTER_ID = "01ARYZ6S41041061050R3GG28E";
const QUEST_ID = "01ARYZ6S41041061050R3GG28Q";
const SESSION_ID = "01ARYZ6S41041061050R3GG28S";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const CAMPAIGN_DIR = `${WORLD_DIR}/campaigns/crown-${CAMPAIGN_ID}`;
const SESSION_PATH = `${CAMPAIGN_DIR}/sessions/${SESSION_ID}.json`;
const MIRA_PATH = `${CAMPAIGN_DIR}/characters/${MIRA}.json`;
const TOBIN_PATH = `${CAMPAIGN_DIR}/characters/${TOBIN}.json`;
const TS = "2026-12-27T10:00:00.000Z";

const character = (id: string, playerId: string, name: string, equipment: unknown[]) => ({
  kind: "character", schemaVersion: 1, id, campaignId: CAMPAIGN_ID, playerId, name,
  system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
  build: {
    abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
    classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }],
    equipment,
  },
}); // prettier-ignore

/** A played session: the party went to the inn, met Vex, won a fight and completed a quest. */
function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/campaign.json`, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  for (const [id, name] of [[ALEX, "Alex"], [BEA, "Bea"]] as const) {
    server.put(`${CAMPAIGN_DIR}/players/${id}.json`, { kind: "player", schemaVersion: 1, id, name, active: true, createdAt: TS, updatedAt: TS });
  }
  server.put(MIRA_PATH, character(MIRA, ALEX, "Mira", [{ name: "GP", quantity: 5 }]));
  server.put(TOBIN_PATH, character(TOBIN, BEA, "Tobin", []));
  server.put(`${WORLD_DIR}/entities/locations/${INN}.json`, {
    kind: "location", schemaVersion: 1, id: INN, worldId: WORLD_ID, name: "The Drowned Anchor", type: "building", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/npcs/${VEX}.json`, {
    kind: "npc", schemaVersion: 1, id: VEX, worldId: WORLD_ID, name: "Captain Vex", category: "npc", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/encounters/${ENCOUNTER_ID}.json`, {
    kind: "encounter", schemaVersion: 1, id: ENCOUNTER_ID, campaignId: CAMPAIGN_ID, name: "Sahuagin raiders", status: "done",
    monsters: [{ id: "g", monster: "srd-5.2:monster:sahuagin-warrior", count: 2 }],
    treasure: [
      { id: "gp", type: "coins", amount: 41, unit: "gp", visibility: "dm" },
      { id: "spears", type: "item", item: "srd-5.2:item:spear", quantity: 3, visibility: "dm" },
    ],
    visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/quests/${QUEST_ID}.json`, {
    kind: "quest", schemaVersion: 1, id: QUEST_ID, campaignId: CAMPAIGN_ID, name: "Into the Fog", status: "completed",
    rewards: [{ id: "xp", type: "xp", amount: 300, visibility: "players" }], visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(SESSION_PATH, {
    kind: "session", schemaVersion: 1, id: SESSION_ID, campaignId: CAMPAIGN_ID, number: 1, name: "Session 1",
    startedAt: new Date(Date.now() - 3_600_000).toISOString(), endedAt: new Date(Date.now() + 3_600_000).toISOString(),
    visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  const log = (type: string, data: Record<string, unknown>) => server.log(CAMPAIGN_DIR, type, { sessionId: SESSION_ID, ...data });
  log("scene.enter", { locationId: INN, name: "The Drowned Anchor" });
  log("npc.met", { npcId: VEX, name: "Captain Vex" });
  log("fight.ended", { name: "Sahuagin raiders", encounterId: ENCOUNTER_ID, outcome: "won", xp: 200, rounds: 3 });
  log("quest.status", { questId: QUEST_ID, name: "Into the Fog", from: "active", to: "completed" });
  log("note", { text: "Alex suspects the mayor" });
  return server;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const equipment = (server: ReturnType<typeof fakeServer>, path: string) => (server.files.get(path)?.data.build as { equipment?: unknown[] }).equipment;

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

describe("Wrap-up mode", () => {
  it("hands out the loot, drafts the recap, keeps loose threads and plans the next session", async () => {
    const server = seed();
    const router = renderApp(`/sessions/${SESSION_ID}`);

    // Experience: the fight's and the quest's XP, and milestone level-ups.
    const xp = await screen.findByRole("region", { name: "Experience" });
    expect(await within(xp).findByText("Fight: Sahuagin raiders")).toBeInTheDocument();
    expect(within(xp).getByText("Quest: Into the Fog")).toBeInTheDocument();
    expect(within(xp).getByText("500 XP shared by 2")).toBeInTheDocument();
    expect(within(xp).getByRole("link", { name: "Level up Mira" })).toHaveAttribute("href", `/characters/${MIRA}/level-up`);

    // Loot: the coins split between the two who played (21 and 20), the spears to Tobin.
    const loot = screen.getByRole("region", { name: "Loot to share out" });
    const coins = (await within(loot).findByText("41 gp")).closest("li") as HTMLElement;
    expect(within(coins).getByLabelText("To")).toHaveValue("split");
    fireEvent.click(within(coins).getByRole("button", { name: "Give" }));
    await vi.waitFor(() => expect(equipment(server, MIRA_PATH)).toEqual([{ name: "GP", quantity: 26 }]));
    await vi.waitFor(() => expect(equipment(server, TOBIN_PATH)).toEqual([{ name: "GP", quantity: 20 }]));
    expect(await within(coins).findByText("Given to Mira, Tobin")).toBeInTheDocument();

    const spears = within(loot).getByText(/Spear/).closest("li") as HTMLElement;
    fireEvent.change(within(spears).getByLabelText("To"), { target: { value: TOBIN } });
    fireEvent.click(within(spears).getByRole("button", { name: "Give" }));
    await vi.waitFor(() => expect(equipment(server, TOBIN_PATH)).toEqual([{ name: "GP", quantity: 20 }, { item: "srd-5.2:item:spear", quantity: 3 }]));
    await vi.waitFor(() => expect(server.files.get(SESSION_PATH)?.data.awarded).toHaveLength(2));
    expect(validateDocument("character", server.files.get(TOBIN_PATH)?.data)).toMatchObject({ ok: true });

    // The recap, drafted from the log and saved.
    const recap = screen.getByRole("region", { name: "Recap" });
    fireEvent.click(within(recap).getByRole("button", { name: "Draft from the log" }));
    const drafted = `The party went to @[The Drowned Anchor](location:${INN}). They met @[Captain Vex](npc:${VEX}). They fought Sahuagin raiders and won. They completed @[Into the Fog](quest:${QUEST_ID}).`;
    expect(within(recap).getByLabelText("Recap")).toHaveValue(drafted);
    fireEvent.click(within(recap).getByRole("button", { name: "Save recap" }));
    await vi.waitFor(() => expect(server.files.get(SESSION_PATH)?.data.recap).toBe(drafted));
    // Saved, it reads as the players will see it: the names link.
    expect(await within(recap).findByRole("link", { name: "Captain Vex" })).toBeInTheDocument();
    expect(within(recap).getByRole("button", { name: "Edit" })).toBeInTheDocument();
    fireEvent.click(within(recap).getByLabelText("Players can see it"));
    await vi.waitFor(() => expect(server.files.get(SESSION_PATH)?.data.visibility).toBe("players"));

    // What changed, for the record.
    const changes = screen.getByRole("region", { name: "What changed in the world" });
    expect(within(changes).getByRole("link", { name: "Into the Fog" })).toBeInTheDocument();
    expect(within(changes).getByRole("link", { name: "The Drowned Anchor" })).toBeInTheDocument();

    // A note from play becomes a loose thread.
    const threads = screen.getByRole("region", { name: "Loose threads" });
    fireEvent.click(within(threads).getByRole("button", { name: "Add “Alex suspects the mayor” as a thread" }));
    await vi.waitFor(() => expect(server.files.get(SESSION_PATH)?.data.threads).toEqual([expect.objectContaining({ text: "Alex suspects the mayor" })]));
    expect(validateDocument("session", server.files.get(SESSION_PATH)?.data)).toMatchObject({ ok: true });

    // The next session, with its date and what to prepare.
    const next = screen.getByRole("region", { name: "Next session" });
    fireEvent.change(within(next).getByLabelText("Date"), { target: { value: "2027-01-10" } });
    fireEvent.change(within(next).getByLabelText("To prepare"), { target: { value: "The smugglers' caves." } });
    fireEvent.click(within(next).getByRole("button", { name: "Create Session 2" }));
    await vi.waitFor(() => expect(router.state.location.pathname).not.toBe(`/sessions/${SESSION_ID}`));
    const made = [...server.files.entries()].find(([p, f]) => p.includes("/sessions/") && f.data.number === 2)?.[1].data;
    expect(made).toMatchObject({ name: "Session 2", date: "2027-01-10", dmNotes: "The smugglers' caves." });
    // It opens in Prepare, where this session is last time, with its thread.
    expect(await screen.findByRole("region", { name: "Last time · Session 1" })).toBeInTheDocument();
    expect(screen.getByLabelText("Alex suspects the mayor")).toBeInTheDocument();
  });
});

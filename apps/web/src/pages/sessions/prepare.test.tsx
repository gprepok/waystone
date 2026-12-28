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
const NPC_ID = "01ARYZ6S41041061050R3GG28G";
const INN = "01ARYZ6S41041061050R3GG28H";
const ENCOUNTER_ID = "01ARYZ6S41041061050R3GG28E";
const LAST = "01ARYZ6S41041061050R3GG28R";
const NEXT = "01ARYZ6S41041061050R3GG28S";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const CAMPAIGN_DIR = `${WORLD_DIR}/campaigns/crown-${CAMPAIGN_ID}`;
const CAMPAIGN_PATH = `${CAMPAIGN_DIR}/campaign.json`;
const LAST_PATH = `${CAMPAIGN_DIR}/sessions/${LAST}.json`;
const NEXT_PATH = `${CAMPAIGN_DIR}/sessions/${NEXT}.json`;
const TS = "2026-12-27T10:00:00.000Z";

function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(CAMPAIGN_PATH, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm",
    secrets: [{ id: "lamp", text: "Someone lights the lamp at midnight.", locationId: INN, found: false }],
    createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/players/${PLAYER_ID}.json`, {
    kind: "player", schemaVersion: 1, id: PLAYER_ID, name: "Alex", active: true, createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/characters/${MIRA}.json`, {
    kind: "character", schemaVersion: 1, id: MIRA, campaignId: CAMPAIGN_ID, playerId: PLAYER_ID, name: "Mira",
    system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS, state: { hitPoints: 3 },
    build: {
      abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
      classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }],
    },
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/npcs/${NPC_ID}.json`, {
    kind: "npc", schemaVersion: 1, id: NPC_ID, worldId: WORLD_ID, name: "Captain Vex", category: "npc", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/locations/${INN}.json`, {
    kind: "location", schemaVersion: 1, id: INN, worldId: WORLD_ID, name: "The Leaky Lantern", type: "building",
    readAloud: "Fog presses against the windows.", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/encounters/${ENCOUNTER_ID}.json`, {
    kind: "encounter", schemaVersion: 1, id: ENCOUNTER_ID, campaignId: CAMPAIGN_ID, name: "Sahuagin raiders", status: "ready",
    monsters: [{ id: "g", monster: "srd-5.2:monster:sahuagin-warrior", count: 2 }], visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/quests/01ARYZ6S41041061050R3GG28Q.json`, {
    kind: "quest", schemaVersion: 1, id: "01ARYZ6S41041061050R3GG28Q", campaignId: CAMPAIGN_ID, name: "Into the Fog", status: "rumoured",
    visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(LAST_PATH, {
    kind: "session", schemaVersion: 1, id: LAST, campaignId: CAMPAIGN_ID, number: 1, name: "Arrival",
    startedAt: "2026-12-20T18:00:00.000Z", endedAt: "2026-12-20T22:00:00.000Z", recap: "The party met Captain Vex.",
    threads: [{ id: "note", text: "Who wrote the note?" }], visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(NEXT_PATH, {
    kind: "session", schemaVersion: 1, id: NEXT, campaignId: CAMPAIGN_ID, number: 2, name: "Into the Fog", visibility: "dm", createdAt: TS, updatedAt: TS,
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

describe("Prepare mode", () => {
  it("picks up last time's threads, plans scenes and readies the checklist and secrets", async () => {
    const server = seed();
    renderApp(`/sessions/${NEXT}`);

    // Last time: the recap and its loose threads.
    const last = await screen.findByRole("region", { name: "Last time · Arrival" });
    expect(within(last).getByText("The party met Captain Vex.")).toBeInTheDocument();
    fireEvent.click(within(last).getByLabelText("Who wrote the note?"));
    await vi.waitFor(() => expect(server.files.get(LAST_PATH)?.data.threads).toEqual([{ id: "note", text: "Who wrote the note?", done: true }]));

    // The party as it stands, and the quest hooks.
    const party = screen.getByRole("region", { name: "The party" });
    expect(await within(party).findByText(/HP 3\/8/)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Quest hooks" })).getByText("Into the Fog")).toBeInTheDocument();

    // Plan a scene with a place, an NPC and the prepared fight.
    fireEvent.click(screen.getByRole("button", { name: "Add a scene" }));
    const form = await screen.findByRole("form", { name: "New scene" });
    fireEvent.change(within(form).getByLabelText("Scene"), { target: { value: "Fog at the Leaky Lantern" } });
    fireEvent.change(within(form).getByLabelText("What's meant to happen"), { target: { value: "Vex asks for help." } });
    fireEvent.click(within(form).getByRole("button", { name: "Social" }));
    await within(form).findByRole("option", { name: "The Leaky Lantern" });
    fireEvent.change(within(form).getByLabelText("Where"), { target: { value: INN } });
    await within(form).findByRole("option", { name: "Sahuagin raiders" });
    fireEvent.change(within(form).getByLabelText("Encounter"), { target: { value: ENCOUNTER_ID } });
    expect(within(form).getByRole("button", { name: "Fight" })).toHaveAttribute("aria-pressed", "true"); // an encounter makes it a fight
    fireEvent.change(within(form).getByLabelText("Add an NPC"), { target: { value: NPC_ID } });
    expect(within(form).getByRole("button", { name: "Remove Captain Vex" })).toBeInTheDocument();
    fireEvent.click(within(form).getByRole("button", { name: "Add a scene" }));

    const card = await screen.findByRole("article", { name: "Fog at the Leaky Lantern" });
    expect(await within(card).findByText("NPCs: Captain Vex")).toBeInTheDocument();
    expect(within(card).getByText("1 clue here")).toBeInTheDocument();
    expect(within(card).getByText("Read-aloud ready")).toBeInTheDocument();
    expect(await within(card).findByText("200 XP")).toBeInTheDocument();
    await vi.waitFor(() => expect(validateDocument("session", server.files.get(NEXT_PATH)?.data)).toMatchObject({ ok: true }));
    expect(server.files.get(NEXT_PATH)?.data.scenes).toEqual([
      expect.objectContaining({ title: "Fog at the Leaky Lantern", summary: "Vex asks for help.", kinds: ["social", "fight"], locationId: INN, npcIds: [NPC_ID], encounterId: ENCOUNTER_ID }),
    ]);

    // A second scene, moved to the front.
    fireEvent.click(screen.getByRole("button", { name: "Add a scene" }));
    const second = await screen.findByRole("form", { name: "New scene" });
    fireEvent.change(within(second).getByLabelText("Scene"), { target: { value: "The causeway" } });
    fireEvent.click(within(second).getByRole("button", { name: "Add a scene" }));
    fireEvent.click(await screen.findByRole("button", { name: "Move “The causeway” up" }));
    await vi.waitFor(() => expect((server.files.get(NEXT_PATH)?.data.scenes as { title: string }[]).map((s) => s.title)).toEqual(["The causeway", "Fog at the Leaky Lantern"]));

    // The usual checklist.
    const checklist = screen.getByRole("region", { name: "Before you start" });
    fireEvent.click(within(checklist).getByRole("button", { name: "Add the usual" }));
    fireEvent.click(await within(checklist).findByLabelText("Everyone's coming"));
    await vi.waitFor(() => expect((server.files.get(NEXT_PATH)?.data.checklist as { done?: boolean }[])[0]).toMatchObject({ text: "Everyone's coming", done: true }));
    expect(server.files.get(NEXT_PATH)?.data.checklist).toHaveLength(5);

    // A secret, tied to the inn.
    const secrets = screen.getByRole("region", { name: "Secrets and clues" });
    fireEvent.change(within(secrets).getByLabelText("A secret or clue"), { target: { value: "The mayor buys from the smugglers." } });
    fireEvent.change(within(secrets).getByLabelText("Found at"), { target: { value: INN } });
    fireEvent.click(within(secrets).getByRole("button", { name: "Add clue" }));
    await vi.waitFor(() => expect(server.files.get(CAMPAIGN_PATH)?.data.secrets).toHaveLength(2));
    expect((server.files.get(CAMPAIGN_PATH)?.data.secrets as { locationId?: string }[])[1]).toMatchObject({ text: "The mayor buys from the smugglers.", locationId: INN, found: false });
  });

  it("ticks off the planned scenes in Play", async () => {
    const server = seed();
    const stored = server.files.get(NEXT_PATH)!;
    server.put(NEXT_PATH, {
      ...stored.data,
      startedAt: new Date(Date.now() - 60_000).toISOString(),
      scenes: [{ id: "s1", title: "Fog at the Leaky Lantern", locationId: INN }, { id: "s2", title: "The causeway", encounterId: ENCOUNTER_ID }],
    });
    renderApp(`/sessions/${NEXT}?mode=play`);
    const plan = await screen.findByRole("region", { name: "The plan · 0 of 2 scenes played" });
    expect(await within(plan).findByText("Sahuagin raiders")).toBeInTheDocument();
    fireEvent.click(within(plan).getByLabelText(/Fog at the Leaky Lantern/));
    await vi.waitFor(() => expect((server.files.get(NEXT_PATH)?.data.scenes as { done?: boolean }[])[0]?.done).toBe(true));
    await vi.waitFor(() => expect(server.events.find((e) => e.type === "scene.played")?.data).toMatchObject({ sceneId: "s1", title: "Fog at the Leaky Lantern" }));
  });
});

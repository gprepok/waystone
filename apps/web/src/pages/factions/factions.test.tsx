import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { validateDocument } from "@waystone/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const NPC_ID = "01ARYZ6S41041061050R3GG28G";
const PORT = "01ARYZ6S41041061050R3GG28F";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const CAMPAIGN_PATH = `${WORLD_DIR}/campaigns/crown-${CAMPAIGN_ID}/campaign.json`;
const TS = "2026-12-27T10:00:00.000Z";

function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken Realms", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(CAMPAIGN_PATH, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/npcs/${NPC_ID}.json`, {
    kind: "npc", schemaVersion: 1, id: NPC_ID, worldId: WORLD_ID, name: "Captain Vex", category: "npc",
    visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/locations/${PORT}.json`, {
    kind: "location", schemaVersion: 1, id: PORT, worldId: WORLD_ID, name: "Gull’s Rest", type: "town",
    visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const fileOf = (server: ReturnType<typeof fakeServer>, kind: string) => [...server.files.entries()].find(([, f]) => f.data.kind === kind) ?? ["", undefined];

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("factions", () => {
  it("adds a faction with a leader and a base, and lists its members", async () => {
    const server = seed();
    renderApp(`/worlds/${WORLD_ID}?tab=factions`);
    fireEvent.click(await screen.findByRole("button", { name: "New faction" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "The Saltwater Brotherhood" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add faction" }));

    expect(await screen.findByRole("heading", { name: "Members" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Goals"), { target: { value: "Control the harbour." } });
    fireEvent.change(screen.getByLabelText("Attitude"), { target: { value: "hostile" } });
    await screen.findByRole("option", { name: "Captain Vex" });
    fireEvent.change(screen.getByLabelText("Leader"), { target: { value: NPC_ID } });
    fireEvent.change(screen.getByLabelText("Based in"), { target: { value: PORT } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    // Back on the page (the form's text areas hold the same text, so wait for the form to close).
    await screen.findByRole("button", { name: "Edit" });
    expect(screen.getByText("Control the harbour.")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Captain Vex" })).toBeInTheDocument();
    const [, file] = fileOf(server, "faction");
    expect(validateDocument("faction", file?.data)).toMatchObject({ ok: true });
    expect(file?.data).toMatchObject({ attitude: "hostile", leaderId: NPC_ID, headquartersId: PORT, goals: "Control the harbour." });

    // The base lists it.
    fireEvent.click(screen.getByRole("link", { name: "Gull’s Rest" }));
    expect(await screen.findByRole("heading", { name: "Factions based here" })).toBeInTheDocument();
  });

  it("makes an NPC a member and a campaign involve the faction", async () => {
    const server = seed();
    const FACTION = "01ARYZ6S41041061050R3GG28J";
    server.put(`${WORLD_DIR}/entities/factions/${FACTION}.json`, {
      kind: "faction", schemaVersion: 1, id: FACTION, worldId: WORLD_ID, name: "The Saltwater Brotherhood", visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    const router = renderApp(`/bestiary/${NPC_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    await screen.findByRole("option", { name: "The Saltwater Brotherhood" });
    fireEvent.change(screen.getByLabelText("Faction"), { target: { value: FACTION } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(await screen.findByRole("link", { name: "of The Saltwater Brotherhood" }));
    expect(await screen.findByRole("link", { name: /Captain Vex/ })).toBeInTheDocument(); // in Members

    await router.navigate({ to: "/campaigns/$campaignId", params: { campaignId: CAMPAIGN_ID }, search: { tab: "factions" } });
    await screen.findByText("No factions added to this campaign yet.");
    fireEvent.click(screen.getByRole("button", { name: "Add factions" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByLabelText("The Saltwater Brotherhood"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Add 1" }));
    await vi.waitFor(() => expect(server.files.get(CAMPAIGN_PATH)?.data.involves).toEqual({ factions: [FACTION] }));
  });
});

describe("lore", () => {
  it("writes a lore entry and groups lore by category", async () => {
    const server = seed();
    const router = renderApp(`/worlds/${WORLD_ID}?tab=lore`);
    fireEvent.click(await screen.findByRole("button", { name: "New lore" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "The Night Velmarra Drowned" } });
    fireEvent.change(within(dialog).getByLabelText("Category"), { target: { value: "legend" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add lore" }));

    expect(await screen.findByRole("heading", { name: "The Night Velmarra Drowned", level: 1 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "The sea rose in a single night." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("button", { name: "Edit" });
    expect(screen.getByText("The sea rose in a single night.")).toBeInTheDocument();
    const [, file] = fileOf(server, "lore");
    expect(validateDocument("lore", file?.data)).toMatchObject({ ok: true });

    await router.navigate({ to: "/worlds/$worldId", params: { worldId: WORLD_ID }, search: { tab: "lore" } });
    await vi.waitFor(() => expect(screen.getByRole("heading", { name: "Legend" })).toBeInTheDocument());
  });
});

import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { validateDocument } from "@waystone/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { locationTree } from "../../data/locations";
import { router as appRouter } from "../../router";
import type { StoredDocument } from "../../storage";
import { TEST_LIBRARY, fakeServer } from "../../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const CAMPAIGN_PATH = `${WORLD_DIR}/campaigns/crown-${CAMPAIGN_ID}/campaign.json`;
const TS = "2026-12-27T10:00:00.000Z";
const REGION = "01ARYZ6S41041061050R3GG28E";
const PORT = "01ARYZ6S41041061050R3GG28F";
const NPC = "01ARYZ6S41041061050R3GG28G";

const location = (id: string, name: string, type: string, parentId?: string) => ({
  kind: "location", schemaVersion: 1, id, worldId: WORLD_ID, name, type, ...(parentId ? { parentId } : {}),
  visibility: "dm", createdAt: TS, updatedAt: TS,
}); // prettier-ignore

function seed(library = TEST_LIBRARY) {
  const server = fakeServer(library);
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken Realms", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(CAMPAIGN_PATH, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/locations/${REGION}.json`, location(REGION, "The Saltmarsh Coast", "region"));
  server.put(`${WORLD_DIR}/entities/locations/${PORT}.json`, location(PORT, "Gull’s Rest", "town", REGION));
  server.put(`${WORLD_DIR}/entities/npcs/${NPC}.json`, {
    kind: "npc", schemaVersion: 1, id: NPC, worldId: WORLD_ID, name: "Old Maren", category: "npc", locationId: PORT,
    visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const stored = (data: ReturnType<typeof location>) => ({ path: data.id, rev: "r", data, migrated: false, readOnly: false }) as unknown as StoredDocument<never>;

describe("locationTree", () => {
  it("nests places, and puts orphans and loops at the top", () => {
    const tree = locationTree([
      stored(location("A", "Region", "region")),
      stored(location("B", "City", "city", "A")),
      stored(location("C", "Tavern", "building", "B")),
      stored(location("D", "Lost", "town", "gone")), // parent deleted
      stored(location("E", "Loop one", "other", "F")),
      stored(location("F", "Loop two", "other", "E")),
    ] as never[]);
    const names = (nodes: typeof tree): unknown[] => nodes.map((n) => [n.location.data.name, names(n.children)]);
    expect(names(tree)).toEqual([
      ["Region", [["City", [["Tavern", []]]]]],
      ["Lost", []],
      // A loop (only possible by editing files by hand) is broken: both go to the top.
      ["Loop one", []],
      ["Loop two", []],
    ]);
  });
});

describe("locations", () => {
  it("shows the world's places as a tree and adds a place inside another", async () => {
    const server = seed();
    renderApp(`/worlds/${WORLD_ID}?tab=locations`);
    expect(await screen.findByRole("tab", { name: /Locations/, selected: true })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("link", { name: /Gull’s Rest/ }));

    // The town's page: where it is, who is there.
    expect(await screen.findByRole("heading", { name: "Gull’s Rest", level: 1 })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Where it is" })).getByRole("link", { name: "The Saltmarsh Coast" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Old Maren/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "New place here" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "The Drowned Anchor" } });
    expect(within(dialog).getByLabelText("Inside")).toHaveValue(PORT);
    fireEvent.click(within(dialog).getByRole("button", { name: "Add location" }));

    expect(await screen.findByRole("heading", { name: "The Drowned Anchor", level: 1 })).toBeInTheDocument();
    const [, file] = [...server.files.entries()].find(([, f]) => f.data.name === "The Drowned Anchor") ?? [];
    expect(file?.data).toMatchObject({ kind: "location", type: "building", parentId: PORT, worldId: WORLD_ID });
    expect(validateDocument("location", file?.data)).toMatchObject({ ok: true });
  });

  it("splits a town into districts", async () => {
    const server = seed();
    renderApp(`/locations/${PORT}`);
    fireEvent.click(await screen.findByRole("button", { name: "New place here" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "The Tar Quarter" } });
    fireEvent.change(within(dialog).getByLabelText("Type"), { target: { value: "district" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add location" }));
    expect(await screen.findByRole("heading", { name: "The Tar Quarter", level: 1 })).toBeInTheDocument();
    expect(screen.getByText("District or quarter")).toBeInTheDocument();
    const [, file] = [...server.files.entries()].find(([, f]) => f.data.name === "The Tar Quarter") ?? [];
    expect(file?.data).toMatchObject({ type: "district", parentId: PORT });
    expect(validateDocument("location", file?.data)).toMatchObject({ ok: true });
  });

  it("can't move a place inside itself", async () => {
    seed();
    renderApp(`/locations/${REGION}`);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const inside = (await screen.findByLabelText("Inside")) as HTMLSelectElement;
    expect([...inside.options].map((o) => o.text)).toEqual(["The whole world"]); // not itself, not Gull's Rest
  });

  it("records which places and NPCs a campaign involves", async () => {
    const server = seed();
    renderApp(`/campaigns/${CAMPAIGN_ID}?tab=locations`);
    await screen.findByText("No locations added to this campaign yet.");
    fireEvent.click(screen.getByRole("button", { name: "Add locations" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByLabelText("Gull’s Rest"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Add 1" }));

    expect(await screen.findByRole("link", { name: /Gull’s Rest/ })).toBeInTheDocument();
    expect(server.files.get(CAMPAIGN_PATH)?.data.involves).toEqual({ locations: [PORT] });
    expect(screen.getByRole("tab", { name: /Locations/ })).toHaveTextContent("1");

    fireEvent.click(screen.getByRole("button", { name: "Remove Gull’s Rest from this campaign" }));
    expect(await screen.findByText("No locations added to this campaign yet.")).toBeInTheDocument();
    expect(server.files.get(CAMPAIGN_PATH)?.data).not.toHaveProperty("involves");
  });

  it("switches tabs with the arrow keys", async () => {
    seed();
    const router = renderApp(`/campaigns/${CAMPAIGN_ID}`);
    const overview = await screen.findByRole("tab", { name: "Overview", selected: true });
    fireEvent.keyDown(overview, { key: "ArrowRight" });
    expect(await screen.findByRole("tab", { name: "Sessions", selected: true })).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ tab: "sessions" });
  });
});

describe("a place's lore", () => {
  const LORE = "01ARYZ6S41041061050R3GG28L";
  const OTHER = "01ARYZ6S41041061050R3GG28M";
  const lore = (id: string, name: string, about: string, fields: Record<string, unknown> = {}) => ({
    kind: "lore", schemaVersion: 1, id, worldId: WORLD_ID, name, category: "history", description: about,
    visibility: "dm", createdAt: TS, updatedAt: TS, ...fields,
  }); // prettier-ignore
  // A section's heading starts with its title (a count may follow).
  const sectionOf = (title: string) => screen.getByRole("heading", { name: new RegExp(`^${title}`) }).closest("section") as HTMLElement;

  it("lists the lore that mentions the place, which leaves Mentioned in", async () => {
    const server = seed();
    server.put(`${WORLD_DIR}/entities/lore/${LORE}.json`, lore(LORE, "The Night of Black Sails", `Raiders burned @[Gull’s Rest](location:${PORT}).`, { summary: "The harbour burned." }));
    server.put(`${WORLD_DIR}/entities/lore/${OTHER}.json`, lore(OTHER, "The salt wars", `Fought along @[The Saltmarsh Coast](location:${REGION}).`));
    server.put(`${WORLD_DIR}/entities/npcs/${NPC}.json`, {
      kind: "npc", schemaVersion: 1, id: NPC, worldId: WORLD_ID, name: "Old Maren", category: "npc", locationId: PORT,
      description: `Born in @[Gull’s Rest](location:${PORT}).`, visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    renderApp(`/locations/${PORT}`);
    const card = await screen.findByRole("link", { name: /The Night of Black Sails/ });
    const section = sectionOf("Lore");
    expect(section).toContainElement(card);
    expect(card).toHaveTextContent("History");
    expect(card).toHaveTextContent("The harbour burned.");
    expect(within(section).getByText("1 entry mentions Gull’s Rest")).toBeInTheDocument();
    expect(within(section).queryByText("The salt wars")).toBeNull(); // about the coast, not the town
    // Mentioned in keeps the rest (the NPC), without the lore.
    const mentioned = sectionOf("Mentioned in");
    expect(within(mentioned).getByRole("link", { name: /Old Maren/ })).toBeInTheDocument();
    expect(within(mentioned).queryByText("The Night of Black Sails")).toBeNull();
  });

  it("starts new lore from the place, already mentioning it", async () => {
    const server = seed();
    renderApp(`/locations/${PORT}`);
    expect(await screen.findByText("No lore about Gull’s Rest yet")).toBeInTheDocument();
    fireEvent.click(within(sectionOf("Lore")).getByRole("button", { name: "New lore" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("In Sunken Realms, about Gull’s Rest.")).toBeInTheDocument();
    const description = within(dialog).getByLabelText("Description") as HTMLTextAreaElement;
    expect(description.value).toBe(`@[Gull’s Rest](location:${PORT}) `);
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "The Night of Black Sails" } });
    fireEvent.change(within(dialog).getByLabelText("Summary"), { target: { value: "The harbour burned." } });
    fireEvent.change(description, { target: { value: `${description.value}thirty years ago.` } });
    fireEvent.click(within(dialog).getByLabelText("Players can see this"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Add lore" }));

    expect(await screen.findByRole("heading", { name: "The Night of Black Sails", level: 1 })).toBeInTheDocument();
    const [, file] = [...server.files.entries()].find(([, f]) => f.data.kind === "lore") ?? [];
    expect(file?.data).toMatchObject({ name: "The Night of Black Sails", summary: "The harbour burned.", visibility: "players", description: `@[Gull’s Rest](location:${PORT}) thirty years ago.` });
    expect(validateDocument("lore", file?.data)).toMatchObject({ ok: true });
  });

  it("shows no empty Lore section where nothing can be added (the player view)", async () => {
    seed({ ...TEST_LIBRARY, readOnly: "player_view" });
    renderApp(`/locations/${PORT}`);
    expect(await screen.findByRole("heading", { name: "Gull’s Rest", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Lore/ })).toBeNull();
  });
});

import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const CAMPAIGN_DIR = `worlds/sunken-${WORLD_ID}/campaigns/crown-${CAMPAIGN_ID}`;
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
  return server;
}

const players = (server: ReturnType<typeof fakeServer>) =>
  [...server.files.entries()].filter(([p]) => p.startsWith(`${CAMPAIGN_DIR}/players/`));

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const router = createRouter({
    routeTree: appRouter.routeTree,
    history: createMemoryHistory({ initialEntries: [`/campaigns/${CAMPAIGN_ID}?tab=party`] }),
  });
  // Rendered in each test after the server is seeded.
  renderApp = () => render(<RouterProvider router={router} />);
});

let renderApp: () => void;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("players", () => {
  it("adds a player to the campaign", async () => {
    const server = seed();
    renderApp();
    expect(await screen.findByText("No players yet. Add the people at your table.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add player" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Alex" } });
    fireEvent.change(within(dialog).getByLabelText("Pronouns"), { target: { value: "they/them" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add player" }));

    expect(await screen.findByText("Alex")).toBeInTheDocument();
    expect(screen.getByText("they/them")).toBeInTheDocument();
    const [[path, file] = []] = players(server);
    expect(path).toMatch(new RegExp(`^${CAMPAIGN_DIR}/players/[0-9A-Z]{26}\\.json$`));
    expect(file?.data).toMatchObject({ kind: "player", name: "Alex", pronouns: "they/them", active: true });
  });

  it("edits a player and sorts inactive ones last", async () => {
    const server = seed();
    server.put(`${CAMPAIGN_DIR}/players/01ARYZ6S41041061050R3GG28C.json`, {
      kind: "player", schemaVersion: 1, id: "01ARYZ6S41041061050R3GG28C", name: "Alex", active: true, createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    server.put(`${CAMPAIGN_DIR}/players/01ARYZ6S41041061050R3GG28D.json`, {
      kind: "player", schemaVersion: 1, id: "01ARYZ6S41041061050R3GG28D", name: "Bea", active: true, createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    renderApp();

    fireEvent.click(await screen.findByRole("button", { name: "Edit Alex" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByLabelText("Plays in this campaign"));
    fireEvent.change(within(dialog).getByLabelText("Notes"), { target: { value: "Discord: @alex" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Inactive")).toBeInTheDocument();
    const names = screen.getAllByRole("button", { name: /^Edit / }).map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Edit Bea", "Edit Alex"]);
    expect(server.files.get(`${CAMPAIGN_DIR}/players/01ARYZ6S41041061050R3GG28C.json`)?.data).toMatchObject({
      active: false,
      dmNotes: "Discord: @alex",
    });
  });

  it("removes a player into the trash", async () => {
    const server = seed();
    server.put(`${CAMPAIGN_DIR}/players/01ARYZ6S41041061050R3GG28C.json`, {
      kind: "player", schemaVersion: 1, id: "01ARYZ6S41041061050R3GG28C", name: "Alex", active: true, createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    renderApp();

    fireEvent.click(await screen.findByRole("button", { name: "Edit Alex" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove player" }));
    const confirm = await screen.findByRole("dialog");
    expect(confirm).toHaveTextContent("Remove Alex?");
    fireEvent.click(within(confirm).getByRole("button", { name: "Remove player" }));

    expect(await screen.findByText("No players yet. Add the people at your table.")).toBeInTheDocument();
    expect(players(server)).toEqual([]);
    expect([...server.trash.values()][0]?.item).toMatchObject({ documentKind: "player", name: "Alex", isFolder: false });
  });
});

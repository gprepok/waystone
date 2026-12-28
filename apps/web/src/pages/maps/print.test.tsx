import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../content/api";
import { router as appRouter } from "../../router";
import { TEST_LIBRARY, fakeServer } from "../../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const COAST = "01ARYZ6S41041061050R3GG28B";
const TOWN = "01ARYZ6S41041061050R3GG28C";
const MAP_ID = "01ARYZ6S41041061050R3GG28M";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const TS = "2026-12-28T10:00:00.000Z";

function seed(library = TEST_LIBRARY) {
  const server = fakeServer(library);
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken Realms", visibility: "players", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/locations/${COAST}.json`, {
    kind: "location", schemaVersion: 1, id: COAST, worldId: WORLD_ID, name: "The Saltmarsh Coast", type: "region", visibility: "players", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/locations/${TOWN}.json`, {
    kind: "location", schemaVersion: 1, id: TOWN, worldId: WORLD_ID, name: "Gull's Rest", type: "town", parentId: COAST, visibility: "players", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/maps/${MAP_ID}.json`, {
    kind: "map", schemaVersion: 1, id: MAP_ID, worldId: WORLD_ID, name: "The coast", locationId: COAST, order: 0,
    picture: { asset: `${WORLD_DIR}/assets/01ARYZ6S41041061050R3GG28P.png`, width: 1200, height: 800 }, scale: { unit: "mi", width: 30 },
    pins: [
      { id: "town", x: 0.5, y: 0.5, visibility: "players", link: { kind: "location", id: TOWN } },
      { id: "wreck", x: 0.8, y: 0.2, label: "The smugglers' cache", visibility: "dm" },
      { id: "dock", x: 0.3, y: 0.6, label: "The old dock", note: "Rotten planks", visibility: "players" },
    ],
    labels: [
      { id: "sea", x: 0.1, y: 0.1, text: "The Grey Sea", visibility: "players" },
      { id: "secret", x: 0.9, y: 0.9, text: "Sahuagin lair", visibility: "dm" },
    ],
    areas: [
      { id: "marsh", name: "The fens", points: [0.1, 0.5, 0.3, 0.5, 0.2, 0.8], visibility: "players" },
      { id: "reef", name: "Drowned reef", points: [0.7, 0.1, 0.9, 0.1, 0.8, 0.3], visibility: "dm" },
    ],
    visibility: "players", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  cleanup();
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const sheet = () => screen.findByRole("article", { name: "Map to print: The coast" }, { timeout: 10_000 });
const keyOf = (page: HTMLElement) => within(page).queryAllByRole("listitem").map((li) => li.textContent);
/** The key, once the pins' places have loaded (until then a pin reads as unnamed). */
const expectKey = (page: HTMLElement, key: string[]) => vi.waitFor(() => expect(keyOf(page)).toEqual(key), { timeout: 10_000 });

beforeEach(() => {
  clearContentCache();
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the printed map", () => {
  it("leaves out what's DM only in the players' version, numbers the pins in a key, and prints", async () => {
    seed();
    renderApp(`/maps/${MAP_ID}`);
    fireEvent.click(await screen.findByRole("link", { name: "Print" }));
    const page = await sheet();
    expect(within(page).getByRole("heading", { name: "The coast" })).toBeInTheDocument();
    await expectKey(page, ["1Gull's Rest", "2The old dock · Rotten planks"]);
    expect(within(page).getByText("The Grey Sea")).toBeInTheDocument();
    expect(within(page).getByText("The fens")).toBeInTheDocument();
    for (const secret of ["The smugglers' cache", "Sahuagin lair", "Drowned reef"]) expect(within(page).queryByText(secret)).toBeNull();
    // A scale bar: a fifth of 30 miles, rounded down to 5.
    expect(within(page).getByRole("figure", { name: "Scale" })).toHaveTextContent("5 mi");
    expect(screen.getByRole("button", { name: "Players' map" })).toHaveAttribute("aria-pressed", "true");

    const print = vi.fn();
    vi.stubGlobal("print", print);
    fireEvent.click(screen.getByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalledOnce();
  });

  it("has everything in the DM's version", async () => {
    seed();
    renderApp(`/maps/${MAP_ID}/print`);
    fireEvent.click(await screen.findByRole("button", { name: "DM's map" }));
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "DM's map" })).toHaveAttribute("aria-pressed", "true"));
    const page = await sheet();
    await expectKey(page, ["1Gull's Rest", "2The smugglers' cache", "3The old dock · Rotten planks"]);
    for (const secret of ["Sahuagin lair", "Drowned reef"]) expect(within(page).getByText(secret)).toBeInTheDocument();
  });
});

describe("maps in the player view", () => {
  const library = { ...TEST_LIBRARY, readOnly: "player_view" as const };

  it("shows the map without editing or a players' preview, and prints only the players' version", async () => {
    seed(library);
    renderApp(`/maps/${MAP_ID}`);
    expect(await screen.findByRole("link", { name: "Print" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "View as players" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Draw/ })).toBeNull();

    renderApp(`/maps/${MAP_ID}/print?version=dm`);
    const page = await sheet();
    expect(screen.queryByRole("group", { name: "Which version" })).toBeNull();
    await expectKey(page, ["1Gull's Rest", "2The old dock · Rotten planks"]);
  });
});

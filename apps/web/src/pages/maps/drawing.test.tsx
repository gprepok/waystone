import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { validateDocument } from "@waystone/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../content/api";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";
import i18n from "../../i18n";
import { DrawingView, STAMPS, addPoint, gridPath, smoothPath } from "./drawing";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const TOWN = "01ARYZ6S41041061050R3GG28C";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const TS = "2026-12-28T10:00:00.000Z";

describe("drawing's sums", () => {
  it("smooths a stroke through its points", () => {
    expect(smoothPath([0, 0, 10, 0])).toBe("M 0.0 0.0 C 1.7 0.0 8.3 0.0 10.0 0.0");
    expect(smoothPath([0, 0, 10, 0, 10, 10], true).endsWith("Z")).toBe(true);
    expect(smoothPath([5, 5])).toBe("M 5 5 l 0.01 0");
  });

  it("keeps a point only once the pointer has moved far enough", () => {
    expect(addPoint([0, 0], 1, 1, 3)).toEqual([0, 0]);
    expect(addPoint([0, 0], 3, 4, 3)).toEqual([0, 0, 3, 4]);
  });

  it("draws square and hex grids", () => {
    expect(gridPath(100, 50, "squares", 50)).toBe("M 0 0 V 50 M 50 0 V 50 M 100 0 V 50 M 0 0 H 100 M 0 50 H 100 ");
    expect(gridPath(100, 100, "hexes", 40).split("Z").length).toBeGreaterThan(5);
    expect(gridPath(100, 100, "none", 40)).toBe("");
  });
});

function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken Realms", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/locations/${TOWN}.json`, {
    kind: "location", schemaVersion: 1, id: TOWN, worldId: WORLD_ID, name: "Gull's Rest", type: "town", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  cleanup();
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const mapDoc = (server: ReturnType<typeof fakeServer>) => [...server.files.entries()].find(([p]) => p.startsWith(`${WORLD_DIR}/maps/`));

/** Draw on the drawing layer: jsdom has no layout, so the viewer is 800 × 500 and a 2000 × 1250 drawing fits it at 0.4. */
function stroke(layer: HTMLElement, points: [number, number][]) {
  const [first, ...rest] = points;
  fireEvent.pointerDown(layer, { pointerId: 1, clientX: first![0], clientY: first![1] });
  for (const [x, y] of rest) fireEvent.pointerMove(layer, { pointerId: 1, clientX: x, clientY: y });
  const last = points[points.length - 1]!;
  fireEvent.pointerUp(layer, { pointerId: 1, clientX: last[0], clientY: last[1] });
}

beforeEach(() => {
  clearContentCache();
  localStorage.clear(); // the tool panel's open groups and recent tools
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("drawing a map", () => {
  it("starts a drawn map outdoors, on parchment, and draws it with brushes, paths, buildings, stamps and text", async () => {
    const server = seed();
    renderApp(`/locations/${TOWN}`);
    fireEvent.click(await screen.findByRole("button", { name: "New map" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByLabelText("Draw it"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Add and start drawing" }));

    // Straight to drawing it: outdoors, on parchment.
    const layer = await screen.findByTestId("draw-layer");
    const [path, created] = mapDoc(server)!;
    expect(created.data).toMatchObject({
      name: "Gull's Rest",
      locationId: TOWN,
      drawing: { width: 2000, height: 1250, kind: "outdoor", background: "parchment", grid: { kind: "none", size: 50 }, shapes: [] },
    });
    expect(created.data.picture).toBeUndefined();

    // Land, with the brush that's ready: screen (300, 200) is (750, 500) on the drawing.
    stroke(layer, [[300, 200], [340, 220], [400, 250]]);
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    // A road, a building, a tower.
    fireEvent.click(screen.getByRole("button", { name: "Road" }));
    stroke(screen.getByTestId("draw-layer"), [[100, 400], [200, 380], [300, 300]]);
    fireEvent.click(screen.getByRole("button", { name: "Building" }));
    stroke(screen.getByTestId("draw-layer"), [[500, 100], [560, 160]]);
    fireEvent.click(screen.getByRole("button", { name: "Tower" }));
    stroke(screen.getByTestId("draw-layer"), [[600, 300]]);
    // Water, with waves on it.
    fireEvent.click(screen.getByRole("button", { name: "Water" }));
    stroke(screen.getByTestId("draw-layer"), [[150, 100], [250, 120]]);
    fireEvent.click(screen.getByRole("button", { name: "Waves" }));
    stroke(screen.getByTestId("draw-layer"), [[200, 110]]);
    // Undo the waves, then bring them back.
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    // Hexes, not squares.
    fireEvent.change(screen.getByLabelText("Grid"), { target: { value: "hexes" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await vi.waitFor(() => expect((server.files.get(path)?.data.drawing as { shapes: unknown[] }).shapes).toHaveLength(6));
    const drawing = server.files.get(path)?.data.drawing as { shapes: Record<string, unknown>[]; grid: { kind: string } };
    expect(drawing.shapes.map((s) => s.type === "stroke" ? s.style : s.type === "stamp" ? s.stamp : s.type)).toEqual(["land", "road", "building", "tower", "water", "waves"]);
    expect(drawing.shapes[0]).toMatchObject({ points: [750, 500, 850, 550, 1000, 625], width: 90 });
    expect(drawing.shapes[2]).toMatchObject({ x: 1250, y: 250, w: 150, h: 150 });
    expect(drawing.grid.kind).toBe("hexes");
    expect(validateDocument("map", server.files.get(path)?.data)).toMatchObject({ ok: true });
    expect(await screen.findByText("Saved")).toBeInTheDocument();

    // The eraser rubs out the road.
    fireEvent.click(screen.getByRole("button", { name: "Eraser" }));
    const road = document.querySelector(`[data-shape="${drawing.shapes[1]!.id}"]`) as Element;
    fireEvent.pointerDown(road, { pointerId: 1 });
    // Text: a name on the map, edited beside it.
    fireEvent.click(screen.getByRole("button", { name: "Text" }));
    stroke(screen.getByTestId("draw-layer"), [[400, 50]]);
    expect(await screen.findByRole("region", { name: "Editing a label" })).toBeInTheDocument();
    await vi.waitFor(() => expect(server.files.get(path)?.data.labels).toEqual([expect.objectContaining({ text: "New label", x: 0.5, y: 0.1 })]));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect((server.files.get(path)?.data.drawing as { shapes: unknown[] }).shapes).toHaveLength(5)); // all but the road
  });

  it("says so when a drawing isn't saved (too big for one map, say), and keeps it", async () => {
    const server = seed();
    renderApp(`/locations/${TOWN}`);
    fireEvent.click(await screen.findByRole("button", { name: "New map" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByLabelText("Draw it"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Add and start drawing" }));
    const layer = await screen.findByTestId("draw-layer");
    stroke(layer, [[300, 200], [340, 220], [400, 250]]);
    // The server refuses the drawing.
    const served = globalThis.fetch;
    vi.stubGlobal("fetch", (url: RequestInfo | URL, init?: RequestInit) =>
      init?.method === "PUT" && String(url).includes("/maps/")
        ? Promise.resolve(Response.json({ error: "invalid_document", message: "Invalid map document" }, { status: 422 }))
        : served(url, init),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Not saved: Invalid map document")).toBeInTheDocument();
    // Nothing was lost: once saving works again, the stroke drawn before is saved.
    vi.stubGlobal("fetch", served);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect((mapDoc(server)?.[1].data.drawing as { shapes: unknown[] }).shapes).toHaveLength(1));
  });

  it("shows a drawn map like any other, and draws over a picture to trace it", async () => {
    const server = seed();
    const MAP = "01ARYZ6S41041061050R3GG28M";
    server.put(`${WORLD_DIR}/maps/${MAP}.json`, {
      kind: "map", schemaVersion: 1, id: MAP, worldId: WORLD_ID, name: "Old chart", locationId: TOWN, order: 0,
      picture: { asset: `${WORLD_DIR}/assets/01ARYZ6S41041061050R3GG28P.png`, width: 1200, height: 800 }, visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    renderApp(`/maps/${MAP}`);
    fireEvent.click(await screen.findByRole("link", { name: "Draw over it" }));
    const layer = await screen.findByTestId("draw-layer");
    // Over the picture, at its size.
    expect(screen.getByLabelText("Background")).toHaveValue("none");
    stroke(layer, [[100, 100], [200, 150]]);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(server.files.get(`${WORLD_DIR}/maps/${MAP}.json`)?.data.drawing).toMatchObject({ width: 1200, height: 800, background: "none" }));

    // Back on the map's page: the picture, with the drawing over it.
    renderApp(`/maps/${MAP}`);
    const viewer = await screen.findByRole("region", { name: "Map: Old chart" });
    const content = await within(viewer).findByTestId("map-content");
    expect(content.querySelector("img")).not.toBeNull();
    expect(content.querySelector("svg [data-shape]")).not.toBeNull();
  });
});

describe("stamps", () => {
  it("every stamp is allowed in a map, has a name, and draws something", () => {
    for (const stamp of STAMPS) {
      const drawing = { width: 400, height: 400, background: "parchment", shapes: [{ id: "s1", type: "stamp", stamp, x: 200, y: 200, size: 60 }] };
      const doc = { kind: "map", schemaVersion: 1, id: "01ARYZ6S41041061050R3GG28M", worldId: "01ARYZ6S41041061050R3GG28A", name: "Map", drawing, visibility: "dm", createdAt: "2026-12-29T10:00:00.000Z", updatedAt: "2026-12-29T10:00:00.000Z" };
      expect(validateDocument("map", doc), stamp).toMatchObject({ ok: true });
      expect(i18n.exists(`maps.draw.stamps.${stamp}`), stamp).toBe(true);
      // More than the same drawing without it (the background is drawn too).
      const count = (d: typeof drawing) => {
        cleanup();
        return render(<DrawingView drawing={d as Parameters<typeof DrawingView>[0]["drawing"]} />).container.querySelectorAll("path, circle, rect").length;
      };
      expect(count(drawing), stamp).toBeGreaterThan(count({ ...drawing, shapes: [] }));
    }
  });
});

describe("drawing inside buildings and dungeons", () => {
  const MAP_ID = "01ARYZ6S41041061050R3GG28M";
  const MAP_PATH = `${WORLD_DIR}/maps/${MAP_ID}.json`;
  const key = (k: string, extra: Record<string, unknown> = {}) => fireEvent.keyDown(window, { key: k, ...extra });
  const shapes = (server: ReturnType<typeof fakeServer>) => (server.files.get(MAP_PATH)?.data.drawing as { shapes: Record<string, unknown>[] }).shapes;
  /** A map of the inn, drawn: a room, a DM-only trap and a barrel. */
  const seedInn = (extra: Record<string, unknown>[] = []) => {
    const server = seed();
    server.put(MAP_PATH, {
      kind: "map", schemaVersion: 1, id: MAP_ID, worldId: WORLD_ID, locationId: TOWN, name: "The inn", order: 0, visibility: "players", createdAt: TS, updatedAt: TS,
      drawing: { width: 2000, height: 1250, kind: "interior", background: "grid-paper", grid: { kind: "squares", size: 50, label: "5 ft" }, shapes: extra },
    }); // prettier-ignore
    return server;
  };

  it("starts an interior on grid paper with a 5 ft grid, and draws a room, doors, a window and furniture", async () => {
    const server = seed();
    renderApp(`/locations/${TOWN}`);
    fireEvent.click(await screen.findByRole("button", { name: "New map" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByLabelText("Draw it"));
    fireEvent.click(within(dialog).getByLabelText(/Building interior/));
    fireEvent.click(within(dialog).getByRole("button", { name: "Add and start drawing" }));
    const layer = await screen.findByTestId("draw-layer");
    const [path, created] = mapDoc(server)!;
    expect(created.data.drawing).toMatchObject({ kind: "interior", background: "grid-paper", grid: { kind: "squares", size: 50, label: "5 ft" } });
    // Rooms and walls, doors and windows, furniture: open; terrain folded away.
    expect(screen.getByRole("button", { name: "Rooms and walls" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Terrain" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: "Land" })).not.toBeInTheDocument();

    // A room, ready from the start: from (100, 100) to (250, 250), on the grid.
    expect(screen.getByRole("button", { name: "Room" })).toHaveAttribute("aria-pressed", "true");
    stroke(layer, [[40, 40], [70, 70], [101, 99]]);
    // A door on its top wall, a window on its left one (turned upright), a secret door at the bottom.
    fireEvent.click(screen.getByRole("button", { name: "Door" }));
    stroke(layer, [[70, 41]]);
    fireEvent.click(screen.getByRole("button", { name: "Window" }));
    stroke(layer, [[41, 80]]);
    fireEvent.click(screen.getByRole("button", { name: "Secret door" }));
    stroke(layer, [[70, 99]]);
    // A barrel, on the grid.
    fireEvent.click(screen.getByRole("button", { name: "Barrel" }));
    stroke(layer, [[81, 79]]);

    // Select it: turn it, duplicate it, hide the copy from players, then delete the copy; move the barrel.
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    stroke(layer, [[80, 80]]);
    const bar = await screen.findByRole("toolbar", { name: "The selected shape" });
    expect(bar).toHaveTextContent("Stamp");
    key("r");
    key("d", { ctrlKey: true });
    fireEvent.click(within(screen.getByRole("toolbar", { name: "The selected shape" })).getByLabelText("DM only"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect((server.files.get(path)?.data.drawing as { shapes: unknown[] }).shapes).toHaveLength(6));
    const saved = (server.files.get(path)?.data.drawing as { shapes: Record<string, unknown>[] }).shapes;
    expect(saved[0]).toMatchObject({ type: "room", form: "rect", x: 100, y: 100, w: 150, h: 150, floor: "wood", wall: "thick" });
    expect(saved[1]).toMatchObject({ type: "opening", kind: "door", x: 175, y: 100, width: 50 });
    expect(saved[1]!.rotation).toBeUndefined();
    expect(saved[2]).toMatchObject({ type: "opening", kind: "window", x: 100, y: 200, rotation: 90 });
    expect(saved[3]).toMatchObject({ type: "opening", kind: "secret", y: 250, visibility: "dm" });
    expect(saved[4]).toMatchObject({ type: "stamp", stamp: "barrel", x: 200, y: 200, size: 50, rotation: 90 });
    expect(saved[5]).toMatchObject({ type: "stamp", stamp: "barrel", x: 250, y: 250, visibility: "dm" });
    expect(validateDocument("map", server.files.get(path)?.data)).toMatchObject({ ok: true });
    expect(await screen.findByText("Saved")).toBeInTheDocument();

    key("Delete");
    stroke(layer, [[80, 80], [90, 80]]);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect((server.files.get(path)?.data.drawing as { shapes: unknown[] }).shapes).toHaveLength(5));
    expect((server.files.get(path)?.data.drawing as { shapes: Record<string, unknown>[] }).shapes[4]).toMatchObject({ stamp: "barrel", x: 225, y: 200 });
  });

  it("draws a round tower and a curved wall", async () => {
    const server = seedInn();
    renderApp(`/maps/${MAP_ID}/draw`);
    const layer = await screen.findByTestId("draw-layer");
    // From the middle outwards: 100 across either way of (750, 500).
    fireEvent.click(screen.getByRole("button", { name: "Round room" }));
    stroke(layer, [[300, 200], [341, 200]]);
    // A wall bent by half, from (1000, 750) to (1100, 750), finished with Enter.
    fireEvent.click(screen.getByRole("button", { name: "Straight wall" }));
    fireEvent.change(screen.getByLabelText("Bend (%)"), { target: { value: "50" } });
    stroke(layer, [[400, 300]]);
    stroke(layer, [[440, 300]]);
    key("Enter");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(shapes(server)).toHaveLength(2));
    expect(shapes(server)[0]).toMatchObject({ type: "room", form: "round", x: 650, y: 400, w: 200, h: 200 });
    expect(shapes(server)[1]).toMatchObject({ type: "wall", style: "thin", points: [1000, 750, 1100, 750], bulges: [0.5] });
    expect(validateDocument("map", server.files.get(MAP_PATH)?.data)).toMatchObject({ ok: true });
  });

  it("folds tool groups away, finds a tool by name, and shrinks to a rail of icons", async () => {
    seedInn();
    renderApp(`/maps/${MAP_ID}/draw`);
    await screen.findByTestId("draw-layer");
    fireEvent.click(screen.getByRole("button", { name: "Furniture" }));
    expect(screen.queryByRole("button", { name: "Barrel" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Find a tool"), { target: { value: "barr" } });
    fireEvent.click(within(screen.getByRole("region", { name: "Tools found" })).getByRole("button", { name: "Barrel" }));
    expect(screen.getByRole("button", { name: "Barrel" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByLabelText("Find a tool"), { target: { value: "" } });
    expect(within(screen.getByRole("region", { name: "Recent" })).getByRole("button", { name: "Barrel" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Shrink to icons" }));
    fireEvent.click(screen.getByRole("button", { name: "Dungeon" }));
    fireEvent.click(within(screen.getByRole("region", { name: "Dungeon" })).getByRole("button", { name: "Pit" }));
    expect(screen.queryByRole("region", { name: "Dungeon" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show the tool names" })).toBeInTheDocument();
  });

  it("selects, deletes and undoes text on the drawing", async () => {
    const server = seedInn();
    renderApp(`/maps/${MAP_ID}/draw`);
    const labels = () => (server.files.get(MAP_PATH)?.data.labels ?? []) as { text: string }[];
    fireEvent.click(await screen.findByRole("button", { name: "Text" }));
    stroke(screen.getByTestId("draw-layer"), [[400, 50]]);
    await vi.waitFor(() => expect(labels()).toHaveLength(1));
    fireEvent.click(within(await screen.findByRole("region", { name: "Editing a label" })).getByRole("button", { name: "Done" }));

    // With Select, the label is picked like a shape, and Delete removes it.
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    const mark = await screen.findByRole("button", { name: "New label" });
    fireEvent.click(mark);
    expect(await screen.findByRole("region", { name: "Editing a label" })).toBeInTheDocument();
    key("Delete");
    await vi.waitFor(() => expect(labels()).toHaveLength(0));
    expect(screen.queryByRole("region", { name: "Editing a label" })).not.toBeInTheDocument();

    // Undo brings it back, undo again takes back adding it, redo adds it again.
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await vi.waitFor(() => expect(labels()).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await vi.waitFor(() => expect(labels()).toHaveLength(0));
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    await vi.waitFor(() => expect(labels()).toEqual([expect.objectContaining({ text: "New label" })]));
  });

  it("leaves DM-only shapes out when viewing the map as players", async () => {
    seedInn([
      { id: "room", type: "room", form: "rect", x: 100, y: 100, w: 300, h: 200, floor: "flagstone", wall: "rock" },
      { id: "trap", type: "stamp", stamp: "trap", x: 200, y: 200, size: 50, visibility: "dm" },
    ]);
    renderApp(`/maps/${MAP_ID}`);
    await screen.findByRole("region", { name: "Map: The inn" });
    await vi.waitFor(() => expect(document.querySelector('[data-shape="trap"]')).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Edit pins and labels" }));
    fireEvent.click(screen.getByLabelText("View as players"));
    expect(document.querySelector('[data-shape="trap"]')).toBeNull();
    expect(document.querySelector('[data-shape="room"]')).not.toBeNull();
  });
});

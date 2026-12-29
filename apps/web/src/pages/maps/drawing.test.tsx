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
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("drawing a map", () => {
  it("starts a drawn map on grid paper and draws it with brushes, paths, buildings, stamps and text", async () => {
    const server = seed();
    renderApp(`/locations/${TOWN}`);
    fireEvent.click(await screen.findByRole("button", { name: "New map" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByLabelText("Draw it"));
    fireEvent.change(within(dialog).getByLabelText("Start on"), { target: { value: "grid-paper" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add and start drawing" }));

    // Straight to drawing it, on grid paper with a 5 ft grid.
    const layer = await screen.findByTestId("draw-layer");
    const [path, created] = mapDoc(server)!;
    expect(created.data).toMatchObject({
      name: "Gull's Rest",
      locationId: TOWN,
      drawing: { width: 2000, height: 1250, background: "grid-paper", grid: { kind: "squares", size: 50, label: "5 ft" }, shapes: [] },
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

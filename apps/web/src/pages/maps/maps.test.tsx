import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { validateDocument } from "@waystone/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../content/api";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";
import { copyFor, fitView } from "./MapViewer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const COAST = "01ARYZ6S41041061050R3GG28B";
const TOWN = "01ARYZ6S41041061050R3GG28C";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const TS = "2026-12-28T10:00:00.000Z";

function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken Realms", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/locations/${COAST}.json`, {
    kind: "location", schemaVersion: 1, id: COAST, worldId: WORLD_ID, name: "The Saltmarsh Coast", type: "region", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/locations/${TOWN}.json`, {
    kind: "location", schemaVersion: 1, id: TOWN, worldId: WORLD_ID, name: "Gull's Rest", type: "town", parentId: COAST, visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  cleanup(); // one app at a time, when a test opens another page fresh
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const maps = (server: ReturnType<typeof fakeServer>) =>
  [...server.files.entries()].filter(([p]) => p.startsWith(`${WORLD_DIR}/maps/`)).map(([, f]) => f.data);

async function newMap(dialog: HTMLElement, name?: string) {
  if (name) fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: name } });
  const input = dialog.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File([new Uint8Array(64)], "map.png", { type: "image/png" })] } });
  const add = within(dialog).getByRole("button", { name: "Add map" });
  await vi.waitFor(() => expect(add).toBeEnabled());
  fireEvent.click(add);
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

describe("the viewer's sums", () => {
  it("fits a picture to the view, centred", () => {
    expect(fitView(800, 500, { width: 1600, height: 800 })).toEqual({ scale: 0.5, x: 0, y: 50 });
  });

  it("loads the smallest copy that's sharp enough, or the picture itself", () => {
    const picture = { asset: "a", width: 4000, height: 3000 };
    expect(copyFor(picture, 200)).toBe(256);
    expect(copyFor(picture, 900)).toBe(1024);
    expect(copyFor(picture, 2048)).toBe(2048);
    expect(copyFor(picture, 2500)).toBeUndefined(); // the picture itself
    expect(copyFor({ ...picture, width: 900 }, 900)).toBeUndefined(); // no copy is smaller than it
  });
});

describe("maps", () => {
  it("adds a map of a place from the world's Maps tab, and views it", async () => {
    const server = seed();
    renderApp(`/worlds/${WORLD_ID}?tab=maps`);
    expect(await screen.findByText("No maps yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "New map" }));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByRole("option", { name: /Gull's Rest/ });
    fireEvent.change(within(dialog).getByLabelText("Map of"), { target: { value: TOWN } });
    await newMap(dialog);

    // Named after the place, its first map, on its own page.
    await vi.waitFor(() => expect(maps(server)).toHaveLength(1));
    const map = maps(server)[0]!;
    expect(map).toMatchObject({ kind: "map", name: "Gull's Rest", locationId: TOWN, order: 0, visibility: "dm", picture: { width: 1200, height: 800 } });
    expect(validateDocument("map", map)).toMatchObject({ ok: true });
    const viewer = await screen.findByRole("region", { name: "Map: Gull's Rest" });
    expect(within(viewer).getByText("100%")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Where this map is" })).toHaveTextContent("Sunken Realms›The Saltmarsh Coast›Gull's Rest");

    // Zoom with the buttons and the keyboard.
    const content = await within(viewer).findByTestId("map-content");
    const before = content.style.transform;
    fireEvent.click(within(viewer).getByRole("button", { name: "Zoom in" }));
    expect(await within(viewer).findByText("150%")).toBeInTheDocument();
    expect(content.style.transform).not.toBe(before);
    fireEvent.keyDown(viewer, { key: "-" });
    expect(await within(viewer).findByText("100%")).toBeInTheDocument();
    fireEvent.keyDown(viewer, { key: "ArrowLeft" });
    fireEvent.keyDown(viewer, { key: "0" });
    expect(content.style.transform).toBe(before);

    // Back on the Maps tab, by place, as the places nest.
    renderApp(`/worlds/${WORLD_ID}?tab=maps`);
    const tab = await screen.findAllByRole("link", { name: "The Saltmarsh Coast" });
    expect(tab.length).toBeGreaterThan(0);
  });

  it("keeps several maps of a place in order, the first its default", async () => {
    const server = seed();
    renderApp(`/locations/${TOWN}`);
    const section = await screen.findByRole("heading", { name: "Maps of this place" });
    expect(await screen.findByText("No map of this place yet.")).toBeInTheDocument();
    fireEvent.click(within(section.closest("section") as HTMLElement).getByRole("button", { name: "New map" }));
    await newMap(await screen.findByRole("dialog"), "Ground floor");
    await screen.findByRole("region", { name: "Map: Ground floor" });

    renderApp(`/locations/${TOWN}`);
    fireEvent.click((await screen.findAllByRole("button", { name: "New map" })).at(-1)!);
    await newMap(await screen.findByRole("dialog"), "Cellar");
    await screen.findByRole("region", { name: "Map: Cellar" });
    await vi.waitFor(() => expect(maps(server).map((m) => [m.name, m.order])).toEqual(expect.arrayContaining([["Ground floor", 0], ["Cellar", 1]])));
    // The place's maps, one click away from each other.
    const others = screen.getByRole("navigation", { name: "The place's maps" });
    expect(within(others).getByRole("link", { name: "Cellar" })).toHaveAttribute("aria-current", "page");

    // The cellar first: it becomes the default.
    renderApp(`/locations/${TOWN}`);
    fireEvent.click((await screen.findAllByRole("button", { name: "Move Cellar earlier" })).at(-1)!);
    await vi.waitFor(() => expect(maps(server).find((m) => m.name === "Cellar")?.order).toBe(0));
    expect(maps(server).find((m) => m.name === "Ground floor")?.order).toBe(1);
  });
});

describe("pins and labels", () => {
  const MAP_ID = "01ARYZ6S41041061050R3GG28M";
  const MAP_PATH = `${WORLD_DIR}/maps/${MAP_ID}.json`;
  const withMap = () => {
    const server = seed();
    server.put(MAP_PATH, {
      kind: "map", schemaVersion: 1, id: MAP_ID, worldId: WORLD_ID, name: "The coast", locationId: COAST, order: 0,
      picture: { asset: `${WORLD_DIR}/assets/01ARYZ6S41041061050R3GG28P.png`, width: 1200, height: 800 },
      visibility: "players", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    return server;
  };
  const doc = (server: ReturnType<typeof fakeServer>) => server.files.get(MAP_PATH)?.data as { pins?: Record<string, unknown>[]; labels?: Record<string, unknown>[] };
  /** A click in the viewer: jsdom has no layout, so the viewer is 800 × 500 and the picture fits it at 0.625. */
  const clickMap = (viewer: HTMLElement, clientX: number, clientY: number) => {
    fireEvent.pointerDown(viewer, { pointerId: 1, clientX, clientY });
    fireEvent.pointerUp(viewer, { pointerId: 1, clientX, clientY });
  };

  it("drops pins and labels, links a pin to a place, and opens it from the place", async () => {
    const server = withMap();
    renderApp(`/maps/${MAP_ID}`);
    const viewer = await screen.findByRole("region", { name: "Map: The coast" });
    await within(viewer).findByTestId("map-content");
    fireEvent.click(screen.getByRole("button", { name: "Edit pins and labels" }));

    // A pin in the middle of the picture: (400 - 25) / 0.625 = 600 of 1200, 250 / 0.625 = 400 of 800.
    fireEvent.click(screen.getByRole("button", { name: "Pin" }));
    clickMap(viewer, 400, 250);
    await vi.waitFor(() => expect(doc(server).pins).toEqual([expect.objectContaining({ x: 0.5, y: 0.5, visibility: "dm" })]));
    const inspector = await screen.findByRole("region", { name: "Editing a pin" });
    await within(inspector).findByRole("option", { name: "Place: Gull's Rest" });
    fireEvent.change(within(inspector).getByLabelText("Links to"), { target: { value: `location|${TOWN}` } });
    fireEvent.click(within(inspector).getByRole("button", { name: "Tower" }));
    fireEvent.click(within(inspector).getByLabelText("Players see it"));
    await vi.waitFor(() =>
      expect(doc(server).pins?.[0]).toMatchObject({ link: { kind: "location", id: TOWN }, icon: "tower", visibility: "players" }),
    );
    // With no label of its own, it's named after what it stands for.
    expect(await within(viewer).findByRole("button", { name: "Gull's Rest" })).toBeInTheDocument();
    fireEvent.click(within(inspector).getByRole("button", { name: "Done" }));

    // A label, named on the spot.
    fireEvent.click(screen.getByRole("button", { name: "Label" }));
    clickMap(viewer, 300, 100);
    const label = await screen.findByRole("region", { name: "Editing a label" });
    const text = within(label).getByLabelText("Text");
    fireEvent.change(text, { target: { value: "THE SALTMARSH COAST" } });
    fireEvent.blur(text);
    await vi.waitFor(() => expect(doc(server).labels).toEqual([expect.objectContaining({ text: "THE SALTMARSH COAST", visibility: "players" })]));
    expect(validateDocument("map", server.files.get(MAP_PATH)?.data)).toMatchObject({ ok: true });
    fireEvent.click(screen.getByRole("button", { name: "Stop editing" }));

    // Viewing: "On this map" opens what the pin stands for.
    const list = await screen.findByRole("region", { name: "On this map" });
    fireEvent.click(within(list).getByRole("button", { name: /Gull's Rest/ }));
    expect(await within(list).findByRole("link", { name: "Open Gull's Rest" })).toHaveAttribute("href", `/locations/${TOWN}`);

    // The place says where it's pinned, and the link opens the map at the pin.
    renderApp(`/locations/${TOWN}`);
    const pinned = await screen.findByRole("link", { name: "The coast" });
    const pinId = String(doc(server).pins?.[0]?.id);
    expect(pinned).toHaveAttribute("href", `/maps/${MAP_ID}?pin=${pinId}`);
    renderApp(`/maps/${MAP_ID}?pin=${pinId}`);
    const opened = await screen.findByRole("region", { name: "On this map" });
    expect(await within(opened).findByRole("button", { name: /Gull's Rest/, pressed: true })).toBeInTheDocument();
  });

  it("moves nothing when the map is dragged, and drops nothing outside edit mode", async () => {
    const server = withMap();
    renderApp(`/maps/${MAP_ID}`);
    const viewer = await screen.findByRole("region", { name: "Map: The coast" });
    await within(viewer).findByTestId("map-content");
    clickMap(viewer, 400, 250);
    fireEvent.click(screen.getByRole("button", { name: "Edit pins and labels" }));
    fireEvent.click(screen.getByRole("button", { name: "Pin" }));
    // A drag pans the map rather than dropping a pin.
    fireEvent.pointerDown(viewer, { pointerId: 1, clientX: 400, clientY: 250 });
    fireEvent.pointerMove(viewer, { pointerId: 1, clientX: 460, clientY: 280 });
    fireEvent.pointerUp(viewer, { pointerId: 1, clientX: 460, clientY: 280 });
    await new Promise((r) => setTimeout(r, 50));
    expect(doc(server).pins).toBeUndefined();
  });
});

describe("the atlas", () => {
  const COAST_MAP = "01ARYZ6S41041061050R3GG28M";
  const TOWN_MAP = "01ARYZ6S41041061050R3GG28N";
  const NIGHT_MAP = "01ARYZ6S41041061050R3GG28Q";
  const asset = (n: string) => `${WORLD_DIR}/assets/01ARYZ6S41041061050R3GG2${n}.png`;
  const path = (id: string) => `${WORLD_DIR}/maps/${id}.json`;
  const atlas = (placed: boolean) => {
    const server = seed();
    const base = { kind: "map", schemaVersion: 1, worldId: WORLD_ID, createdAt: TS, updatedAt: TS };
    server.put(path(COAST_MAP), { ...base, id: COAST_MAP, name: "The coast", locationId: COAST, order: 0, picture: { asset: asset("8A"), width: 1200, height: 800 }, visibility: "players",
      pins: [{ id: "lair", x: 0.2, y: 0.2, label: "Smugglers' lair", visibility: "dm" }] }); // prettier-ignore
    server.put(path(TOWN_MAP), { ...base, id: TOWN_MAP, name: "By day", locationId: TOWN, order: 0, picture: { asset: asset("8B"), width: 1000, height: 1000 }, visibility: "players",
      ...(placed ? { placement: { mapId: COAST_MAP, x: 0.5, y: 0.5, width: 0.1 } } : {}) }); // prettier-ignore
    server.put(path(NIGHT_MAP), { ...base, id: NIGHT_MAP, name: "By night", locationId: TOWN, order: 1, picture: { asset: asset("8C"), width: 1000, height: 1000 }, visibility: "dm" }); // prettier-ignore
    return server;
  };

  it("places a town's map on the coast's, lined up with the panel's controls", async () => {
    const server = atlas(false);
    renderApp(`/maps/${COAST_MAP}`);
    await within(await screen.findByRole("region", { name: "Map: The coast" })).findByTestId("map-content");
    fireEvent.click(screen.getByRole("button", { name: "Edit pins and labels" }));
    fireEvent.click(screen.getByRole("button", { name: "Place a map" }));
    const list = await screen.findByRole("region", { name: "Place a map" });
    fireEvent.click(await within(list).findByRole("button", { name: /Gull's Rest: By day.*Not placed yet/ }));

    const panel = await screen.findByRole("region", { name: "Placing: Gull's Rest: By day" });
    // 12% of the coast's width by the slider; a turn typed exactly.
    fireEvent.change(within(panel).getByRole("slider", { name: "Size, as a share of this map's width" }), { target: { value: "12" } });
    const turn = within(panel).getByRole("spinbutton", { name: "Turn (°)" });
    fireEvent.change(turn, { target: { value: "15" } });
    fireEvent.blur(turn);
    fireEvent.click(within(panel).getByRole("button", { name: "Move it right" }));
    expect(document.querySelector(`[data-placing="${TOWN_MAP}"]`)).not.toBeNull();
    fireEvent.click(within(panel).getByRole("button", { name: "Place it here" }));
    await vi.waitFor(() => expect(server.files.get(path(TOWN_MAP))?.data.placement).toEqual({ mapId: COAST_MAP, x: 0.505, y: 0.5, width: 0.12, rotation: 15 }));
    expect(validateDocument("map", server.files.get(path(TOWN_MAP))?.data)).toMatchObject({ ok: true });
    // Placed: drawn on the coast, and offered to zoom into.
    await vi.waitFor(() => expect(document.querySelector(`[data-placed="${TOWN_MAP}"]`)).not.toBeNull());
  });

  it("zooms into a placed map, switches its floor, and keeps the view in the address", async () => {
    atlas(true);
    const router = renderApp(`/maps/${COAST_MAP}`);
    const viewer = await screen.findByRole("region", { name: "Map: The coast" });
    await within(viewer).findByTestId("map-content");
    expect(document.querySelector(`[data-placed="${TOWN_MAP}"]`)).toHaveAttribute("aria-label", "Gull's Rest");
    // The address follows the view.
    await vi.waitFor(() => expect((router.state.location.search as { at?: string }).at).toMatch(/^0\.5000,0\.5000,1\.000$/));

    fireEvent.click(await screen.findByRole("button", { name: "Zoom into Gull's Rest" }));
    // The town fills the view: you're looking at it, a level down.
    const where = await screen.findByRole("navigation", { name: "Where you are on the map" });
    expect(within(where).getByRole("button", { name: "Gull's Rest" })).toHaveAttribute("aria-current", "location");
    expect(screen.getByText("Looking at")).toBeInTheDocument();
    await vi.waitFor(() => expect(Number((router.state.location.search as { at?: string }).at?.split(",")[2])).toBeGreaterThan(5));

    // Its other map, in the same place.
    const floors = screen.getByRole("group", { name: "Maps of this place" });
    fireEvent.click(within(floors).getByRole("button", { name: "By night" }));
    expect(await screen.findByRole("link", { name: "By night" })).toHaveAttribute("href", `/maps/${NIGHT_MAP}`);

    // Back out to the coast from the breadcrumbs.
    fireEvent.click(within(where).getByRole("button", { name: "The coast" }));
    await vi.waitFor(() => expect(screen.queryByRole("navigation", { name: "Where you are on the map" })).not.toBeInTheDocument());
  });

  it("shows what players see", async () => {
    atlas(true);
    renderApp(`/maps/${COAST_MAP}`);
    const list = await screen.findByRole("region", { name: "On this map" });
    expect(within(list).getByRole("button", { name: /Smugglers' lair/ })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("View as players"));
    await vi.waitFor(() => expect(within(list).queryByRole("button", { name: /Smugglers' lair/ })).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Smugglers' lair (DM only)" })).not.toBeInTheDocument();
  });
});

describe("full screen", () => {
  const MAP_ID = "01ARYZ6S41041061050R3GG28M";
  it("opens a map over the whole window, kept in the address, and the drawing page too", async () => {
    const server = seed();
    server.put(`${WORLD_DIR}/maps/${MAP_ID}.json`, {
      kind: "map", schemaVersion: 1, id: MAP_ID, worldId: WORLD_ID, name: "The coast", locationId: COAST, order: 0,
      drawing: { width: 2000, height: 1250, background: "parchment", shapes: [] }, visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    const router = renderApp(`/maps/${MAP_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Full screen" }));
    const full = await screen.findByRole("region", { name: "The coast: full screen" });
    expect(within(full).getByRole("region", { name: "Map: The coast" })).toBeInTheDocument();
    expect((router.state.location.search as { full?: string }).full).toBe("1");
    fireEvent.click(within(full).getByRole("button", { name: "Exit full screen" }));
    await vi.waitFor(() => expect(screen.queryByRole("region", { name: "The coast: full screen" })).not.toBeInTheDocument());
    expect((router.state.location.search as { full?: string }).full).toBeUndefined();

    // Drawing, full screen: the tools and Save come along.
    renderApp(`/maps/${MAP_ID}/draw?full=1`);
    const drawing = await screen.findByRole("region", { name: "Drawing: The coast: full screen" });
    expect(within(drawing).getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(within(drawing).getByRole("button", { name: "Forest" })).toBeInTheDocument();
  });
});

describe("scale, measuring and areas", () => {
  const MAP_ID = "01ARYZ6S41041061050R3GG28M";
  const MAP_PATH = `${WORLD_DIR}/maps/${MAP_ID}.json`;
  /** jsdom has no layout: the viewer is 800 × 500, a 1200 × 800 picture fits at 0.625, 25 px in from the left. */
  const at = (fx: number, fy: number) => ({ clientX: 25 + fx * 750, clientY: fy * 500 });
  const click = (viewer: HTMLElement, fx: number, fy: number) => {
    fireEvent.pointerDown(viewer, { pointerId: 1, ...at(fx, fy) });
    fireEvent.pointerUp(viewer, { pointerId: 1, ...at(fx, fy) });
  };
  const open = async (data: Record<string, unknown>) => {
    const server = seed();
    server.put(MAP_PATH, {
      kind: "map", schemaVersion: 1, id: MAP_ID, worldId: WORLD_ID, name: "The coast", locationId: COAST, order: 0,
      visibility: "players", createdAt: TS, updatedAt: TS, ...data,
    }); // prettier-ignore
    renderApp(`/maps/${MAP_ID}`);
    const viewer = await screen.findByRole("region", { name: "Map: The coast" });
    await within(viewer).findByTestId("map-content");
    return { server, viewer };
  };
  const picture = { picture: { asset: `${WORLD_DIR}/assets/01ARYZ6S41041061050R3GG28P.png`, width: 1200, height: 800 } };

  it("sets the scale from a known distance, then measures a route and its travel time", async () => {
    const { server, viewer } = await open(picture);
    expect(screen.getByRole("button", { name: "Measure" })).toBeDisabled(); // no scale yet
    fireEvent.click(screen.getByRole("button", { name: "Edit pins and labels" }));
    fireEvent.click(screen.getByRole("button", { name: "Scale" }));
    // Half the map's width apart: 600 px, which is 10 miles.
    click(viewer, 0.1, 0.5);
    click(viewer, 0.6, 0.5);
    const panel = await screen.findByRole("region", { name: "The map's scale" });
    fireEvent.change(within(panel).getByLabelText("Distance"), { target: { value: "10" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Set the scale" }));
    await vi.waitFor(() => expect(server.files.get(MAP_PATH)?.data.scale).toEqual({ unit: "mi", width: 20 }));
    expect(await within(viewer).findByTestId("scale-bar")).toHaveTextContent(/mi$/);
    fireEvent.click(screen.getByRole("button", { name: "Stop editing" }));

    // Measure the same 10 miles.
    fireEvent.click(screen.getByRole("button", { name: "Measure" }));
    click(viewer, 0.1, 0.5);
    click(viewer, 0.6, 0.5);
    const measuring = await screen.findByRole("region", { name: "Measuring" });
    expect(within(measuring).getByRole("status")).toHaveTextContent("10 mi");
    const normal = within(measuring).getByRole("row", { name: /Normal/ });
    expect(normal).toHaveTextContent("3 h 20 min");
    expect(normal).toHaveTextContent("0.4 days");
    expect(within(measuring).getByRole("row", { name: /Fast/ })).toHaveTextContent("2 h 30 min");
    // Nothing was saved by measuring.
    expect(server.files.get(MAP_PATH)?.data.pins).toBeUndefined();
  });

  it("draws a named area, DM only at first", async () => {
    const { server, viewer } = await open(picture);
    fireEvent.click(screen.getByRole("button", { name: "Edit pins and labels" }));
    fireEvent.click(screen.getByRole("button", { name: "Area" }));
    click(viewer, 0.2, 0.2);
    click(viewer, 0.5, 0.2);
    click(viewer, 0.4, 0.6);
    fireEvent.click(await screen.findByRole("button", { name: "Finish the area" }));
    await vi.waitFor(() => expect(server.files.get(MAP_PATH)?.data.areas).toEqual([expect.objectContaining({ name: "New area", visibility: "dm", points: [0.2, 0.2, 0.5, 0.2, 0.4, 0.6] })]));
    const inspector = await screen.findByRole("region", { name: "Editing an area" });
    const name = within(inspector).getByLabelText("Name");
    fireEvent.change(name, { target: { value: "The Free Coast" } });
    fireEvent.blur(name);
    fireEvent.click(within(inspector).getByRole("button", { name: "Green" }));
    await vi.waitFor(() => expect(server.files.get(MAP_PATH)?.data.areas).toEqual([expect.objectContaining({ name: "The Free Coast", color: "green" })]));
    expect(validateDocument("map", server.files.get(MAP_PATH)?.data)).toMatchObject({ ok: true });
    fireEvent.click(screen.getByRole("button", { name: "Stop editing" }));
    expect(await within(screen.getByRole("region", { name: "Areas" })).findByRole("button", { name: /The Free Coast/ })).toBeInTheDocument();
  });

  it("links an area to a place, with a note, and opens it like a pin", async () => {
    const area = { id: "freecoast", name: "The Free Coast", points: [0.2, 0.2, 0.5, 0.2, 0.4, 0.6], visibility: "dm" };
    const { server, viewer } = await open({ ...picture, areas: [area] });
    fireEvent.click(screen.getByRole("button", { name: "Edit pins and labels" }));
    fireEvent.pointerDown(document.querySelector('[data-area="freecoast"]')!);
    const inspector = await screen.findByRole("region", { name: "Editing an area" });
    const linksTo = within(inspector).getByLabelText("Links to");
    await within(linksTo).findByRole("option", { name: "Place: Gull's Rest" });
    fireEvent.change(linksTo, { target: { value: `location|${TOWN}` } });
    const note = within(inspector).getByLabelText("Note");
    fireEvent.change(note, { target: { value: "Free of the crown's taxes since the last war." } });
    fireEvent.blur(note);
    await vi.waitFor(() =>
      expect(server.files.get(MAP_PATH)?.data.areas).toEqual([
        expect.objectContaining({ link: { kind: "location", id: TOWN }, note: "Free of the crown's taxes since the last war." }),
      ]),
    );
    expect(validateDocument("map", server.files.get(MAP_PATH)?.data)).toMatchObject({ ok: true });

    // Outside edit mode its name on the map opens it: the note, and what it stands for.
    fireEvent.click(screen.getByRole("button", { name: "Stop editing" }));
    fireEvent.click(await within(viewer).findByRole("button", { name: "The Free Coast" }));
    const areas = screen.getByRole("region", { name: "Areas" });
    expect(within(areas).getByText("Free of the crown's taxes since the last war.")).toBeInTheDocument();
    expect(within(areas).getByRole("link", { name: "Open Gull's Rest" })).toHaveAttribute("href", `/locations/${TOWN}`);

    // And the place lists the map, opening at the area.
    renderApp(`/locations/${TOWN}`);
    const onMap = await screen.findByRole("link", { name: "The coast" });
    expect(onMap.getAttribute("href")).toContain("area=freecoast");
  });

  it("makes a new place for a pin or an area from the map, and links it", async () => {
    const pin = { id: "tower", x: 0.6, y: 0.3, label: "The Old Tower", visibility: "dm" };
    const area = { id: "freecoast", name: "The Free Coast", points: [0.2, 0.2, 0.5, 0.2, 0.4, 0.6], visibility: "dm" };
    const { server, viewer } = await open({ ...picture, pins: [pin], areas: [area] });
    const places = () => [...server.files.values()].map((f) => f.data).filter((d) => d.kind === "location");
    fireEvent.click(screen.getByRole("button", { name: "Edit pins and labels" }));

    // A pin: named after its label, inside the place the map shows (the coast).
    fireEvent.click(within(viewer).getByRole("button", { name: "The Old Tower (DM only)" }));
    let inspector = await screen.findByRole("region", { name: "Editing a pin" });
    fireEvent.click(await within(inspector).findByRole("button", { name: "New place" }));
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Name")).toHaveValue("The Old Tower");
    expect(within(dialog).getByLabelText("Inside")).toHaveValue(COAST);
    fireEvent.change(within(dialog).getByLabelText("Type"), { target: { value: "landmark" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add location" }));
    await vi.waitFor(() => expect(places().find((l) => l.name === "The Old Tower")).toMatchObject({ type: "landmark", parentId: COAST, worldId: WORLD_ID }));
    const tower = places().find((l) => l.name === "The Old Tower")!;
    await vi.waitFor(() => expect(server.files.get(MAP_PATH)?.data.pins).toEqual([expect.objectContaining({ id: "tower", link: { kind: "location", id: tower.id } })]));
    expect(validateDocument("location", tower)).toMatchObject({ ok: true });
    // Still on the map.
    expect(screen.getByRole("region", { name: "Map: The coast" })).toBeInTheDocument();
    fireEvent.click(within(inspector).getByRole("button", { name: "Done" }));

    // An area: a region by default.
    fireEvent.pointerDown(document.querySelector('[data-area="freecoast"]')!);
    inspector = await screen.findByRole("region", { name: "Editing an area" });
    fireEvent.click(await within(inspector).findByRole("button", { name: "New place" }));
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Name")).toHaveValue("The Free Coast");
    expect(within(dialog).getByLabelText("Type")).toHaveValue("region");
    fireEvent.click(within(dialog).getByRole("button", { name: "Add location" }));
    await vi.waitFor(() => expect(places().find((l) => l.name === "The Free Coast")).toMatchObject({ type: "region", parentId: COAST }));
    const coast = places().find((l) => l.name === "The Free Coast")!;
    await vi.waitFor(() => expect(server.files.get(MAP_PATH)?.data.areas).toEqual([expect.objectContaining({ id: "freecoast", link: { kind: "location", id: coast.id } })]));
    expect(validateDocument("map", server.files.get(MAP_PATH)?.data)).toMatchObject({ ok: true });
  });

  it("says so when a change to the map isn't saved, instead of quietly undoing it", async () => {
    const area = { id: "freecoast", name: "The Free Coast", points: [0.2, 0.2, 0.5, 0.2, 0.4, 0.6], visibility: "dm" };
    await open({ ...picture, areas: [area] });
    // The server refuses the map (as one with out-of-date schemas would).
    const served = globalThis.fetch;
    vi.stubGlobal("fetch", (url: RequestInfo | URL, init?: RequestInit) =>
      init?.method === "PUT" && String(url).includes("/maps/")
        ? Promise.resolve(Response.json({ error: "invalid_document", message: "Invalid map document" }, { status: 422 }))
        : served(url, init),
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit pins and labels" }));
    fireEvent.pointerDown(document.querySelector('[data-area="freecoast"]')!);
    const inspector = await screen.findByRole("region", { name: "Editing an area" });
    fireEvent.click(within(inspector).getByRole("button", { name: "Green" }));
    const alert = await screen.findByText("That change wasn't saved: Invalid map document");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await vi.waitFor(() => expect(alert).not.toBeInTheDocument());
  });

  it("makes a map of a drawn area, of a new place, placed where the area was", async () => {
    const area = { id: "cross", name: "The Cross", points: [0.2, 0.2, 0.3, 0.2, 0.3, 0.4], visibility: "dm" };
    const shapes = [{ id: "keep", type: "stamp", stamp: "castle", x: 300, y: 240, size: 40 }];
    const { server } = await open({ drawing: { width: 1200, height: 800, background: "parchment", grid: { kind: "squares", size: 40, label: "1 mile" }, shapes }, areas: [area] });
    fireEvent.click(screen.getByRole("button", { name: "Edit pins and labels" }));
    fireEvent.pointerDown(document.querySelector('[data-area="cross"]')!);
    const inspector = await screen.findByRole("region", { name: "Editing an area" });
    fireEvent.click(within(inspector).getByRole("button", { name: "Make a map of this area" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("New place's name")).toHaveValue("The Cross");
    expect(within(dialog).getByLabelText("Type")).toHaveValue("city");
    fireEvent.click(within(dialog).getByRole("button", { name: "Make the map" }));

    const place = () => [...server.files.values()].map((f) => f.data).find((d) => d.kind === "location" && d.name === "The Cross");
    await vi.waitFor(() => expect(maps(server).find((m) => m.name === "The Cross")).toBeDefined());
    const sub = maps(server).find((m) => m.name === "The Cross")!;
    expect(place()).toMatchObject({ type: "city", parentId: COAST });
    // 120 × 160 px of a 1200 px map 30 miles across (40 px a mile-square): 3 miles across.
    expect(sub).toMatchObject({
      locationId: place()!.id,
      placement: { mapId: MAP_ID, x: 0.25, y: 0.3, width: 0.1 },
      scale: { unit: "mi", width: 3 },
      drawing: { width: 2000, height: 2667, background: "parchment", shapes: [{ stamp: "castle", x: 1000, y: 1333.3, size: 667 }] },
    });
    expect(validateDocument("map", sub)).toMatchObject({ ok: true });
    // The area now stands for the place.
    await vi.waitFor(() => expect(server.files.get(MAP_PATH)?.data.areas).toEqual([expect.objectContaining({ link: { kind: "location", id: place()!.id } })]));
    // And the new map opens to be drawn on.
    expect(await screen.findByRole("heading", { name: /The Cross/ })).toBeInTheDocument();
  });

  it("measures a drawn map by its grid, in rounds of movement up close", async () => {
    const { viewer } = await open({ drawing: { width: 1200, height: 800, background: "grid-paper", grid: { kind: "squares", size: 40, label: "5 ft" }, shapes: [] } });
    // 1200 px at 40 px a square of 5 ft: 150 ft across.
    fireEvent.click(screen.getByRole("button", { name: "Measure" }));
    click(viewer, 0.1, 0.5);
    click(viewer, 0.5, 0.5);
    const measuring = await screen.findByRole("region", { name: "Measuring" });
    expect(within(measuring).getByRole("status")).toHaveTextContent("60 ft");
    expect(measuring).toHaveTextContent("2 rounds of movement at a 30 ft speed");
  });
});

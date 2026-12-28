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

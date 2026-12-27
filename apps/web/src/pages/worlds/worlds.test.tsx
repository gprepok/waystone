import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";

const WORLD_PATH = "worlds/sunken-realms-01ARYZ6S41041061050R3GG28A/world.json";
const WORLD = {
  kind: "world",
  schemaVersion: 1,
  id: "01ARYZ6S41041061050R3GG28A",
  name: "Sunken Realms",
  summary: "Drowned kingdoms.",
  visibility: "dm",
  createdAt: "2026-12-27T10:00:00.000Z",
  updatedAt: "2026-12-27T10:00:00.000Z",
  futureField: "kept",
};

function renderApp(path: string) {
  const router = createRouter({
    routeTree: appRouter.routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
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

describe("worlds", () => {
  it("creates a world and opens it", async () => {
    const server = fakeServer();
    const router = renderApp("/worlds");
    expect(await screen.findByText("No worlds yet")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "New world" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Faerûn" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create a world" }));

    expect(await screen.findByRole("heading", { name: "Faerûn" })).toBeInTheDocument();
    const path = [...server.files.keys()][0] ?? "";
    expect(path).toMatch(/^worlds\/faerun-[0-9A-Z]{26}\/world\.json$/);
    const saved = server.files.get(path)?.data;
    expect(saved).toMatchObject({ kind: "world", schemaVersion: 1, name: "Faerûn", visibility: "dm" });
    expect(router.state.location.pathname).toBe(`/worlds/${String(saved?.id)}`);
  });

  it("edits only the changed fields and keeps unknown ones", async () => {
    const server = fakeServer();
    server.put(WORLD_PATH, WORLD);
    renderApp(`/worlds/${WORLD.id}`);

    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Summary"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Tags"), { target: { value: "coast, undead" } });
    fireEvent.click(screen.getByLabelText("Players can see this"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("button", { name: "Edit" })).toBeInTheDocument();
    const saved = server.files.get(WORLD_PATH)?.data;
    expect(saved).toMatchObject({ name: "Sunken Realms", tags: ["coast", "undead"], visibility: "players", futureField: "kept" });
    expect(saved).not.toHaveProperty("summary");
    expect(await screen.findByText("coast")).toBeInTheDocument();
  });

  it("asks before overwriting a field that was changed elsewhere", async () => {
    const server = fakeServer();
    server.put(WORLD_PATH, WORLD);
    renderApp(`/worlds/${WORLD.id}`);

    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Mine" } });
    act(() => server.externalWrite(WORLD_PATH, { ...WORLD, name: "Theirs" }));
    expect(await screen.findByText("Changed elsewhere")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Edited in two places")).toBeInTheDocument();
    expect(server.files.get(WORLD_PATH)?.data.name).toBe("Theirs");

    fireEvent.click(screen.getByRole("button", { name: "Keep my version" }));
    expect(await screen.findByRole("heading", { name: "Mine" })).toBeInTheDocument();
    expect(server.files.get(WORLD_PATH)?.data.name).toBe("Mine");
  });

  it("shows a world's campaigns and creates one in it", async () => {
    const server = fakeServer();
    server.put(WORLD_PATH, WORLD);
    const router = renderApp(`/worlds/${WORLD.id}`);

    expect(await screen.findByText("No campaigns in this world yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "New campaign" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "The Drowned Crown" } });
    fireEvent.change(within(dialog).getByLabelText("Status"), { target: { value: "active" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create a campaign" }));

    expect(await screen.findByRole("heading", { name: "The Drowned Crown" })).toBeInTheDocument();
    const path = [...server.files.keys()].find((p) => p.endsWith("campaign.json")) ?? "";
    expect(path.startsWith("worlds/sunken-realms-01ARYZ6S41041061050R3GG28A/campaigns/the-drowned-crown-")).toBe(true);
    expect(server.files.get(path)?.data).toMatchObject({
      worldId: WORLD.id,
      status: "active",
      system: { id: "dnd5e", ruleset: "2024" },
    });
    expect(router.state.location.pathname).toMatch(/^\/campaigns\/[0-9A-Z]{26}$/);
    expect(screen.getByRole("link", { name: "Sunken Realms" })).toBeInTheDocument();
  });

  it("picks up worlds added on another device", async () => {
    const server = fakeServer();
    renderApp("/worlds");
    expect(await screen.findByText("No worlds yet")).toBeInTheDocument();
    act(() => server.externalWrite(WORLD_PATH, WORLD));
    expect(await screen.findByText("Sunken Realms")).toBeInTheDocument();
  });

  it.each(["/worlds", "/campaigns", "/trash", `/worlds/${WORLD.id}`])("explains that %s needs an open library", async (path) => {
    fakeServer(null);
    renderApp(path);
    expect(await screen.findByText(/Open or create a library on the Home page/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Home" })).toHaveAttribute("href", "/");
  });
});

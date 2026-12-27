import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { router as appRouter } from "../router";
import { fakeServer } from "../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const WORLD_DIR = `worlds/sunken-realms-${WORLD_ID}`;
const CAMPAIGN_PATH = `${WORLD_DIR}/campaigns/crown-${CAMPAIGN_ID}/campaign.json`;
const TS = "2026-12-27T10:00:00.000Z";

function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken Realms",
    visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(CAMPAIGN_PATH, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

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

describe("trash", () => {
  it("deleting a world moves it and its campaigns to the trash, and restore brings them back", async () => {
    const server = seed();
    const router = renderApp(`/worlds/${WORLD_ID}`);

    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("The world and its campaign move to the trash");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("No worlds yet")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/worlds");
    expect(server.files.size).toBe(0);

    await router.navigate({ to: "/trash" });
    expect(await screen.findByText("Sunken Realms")).toBeInTheDocument();
    expect(screen.getByText(/2 documents/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));

    expect(await screen.findByText("“Sunken Realms” is back where it was.")).toBeInTheDocument();
    expect(await screen.findByText("The trash is empty")).toBeInTheDocument();
    expect([...server.files.keys()].sort()).toEqual([CAMPAIGN_PATH, `${WORLD_DIR}/world.json`].sort());
  });

  it("deletes a campaign but keeps its world", async () => {
    const server = seed();
    const router = renderApp(`/campaigns/${CAMPAIGN_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("No campaigns in this world yet.")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/worlds/${WORLD_ID}`);
    expect([...server.files.keys()]).toEqual([`${WORLD_DIR}/world.json`]);
  });

  it("refuses to delete a version the user hasn't seen", async () => {
    const server = seed();
    renderApp(`/campaigns/${CAMPAIGN_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    // Changed on disk, but the watcher hasn't reported it yet.
    server.put(CAMPAIGN_PATH, { ...server.files.get(CAMPAIGN_PATH)?.data, name: "Renamed" });
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText(/changed somewhere else in the meantime/)).toBeInTheDocument();
    expect(server.files.has(CAMPAIGN_PATH)).toBe(true);
  });

  it("deletes forever only after confirming", async () => {
    const server = seed();
    const router = renderApp(`/campaigns/${CAMPAIGN_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
    await screen.findByText("No campaigns in this world yet.");

    await router.navigate({ to: "/trash" });
    fireEvent.click(await screen.findByRole("button", { name: "Delete forever" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Delete “The Drowned Crown” forever?");
    expect(server.trash.size).toBe(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete forever" }));

    expect(await screen.findByText("The trash is empty")).toBeInTheDocument();
    expect(server.trash.size).toBe(0);
  });

  it("empties the trash after confirming", async () => {
    const server = seed();
    const router = renderApp(`/worlds/${WORLD_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
    await screen.findByText("No worlds yet");

    await router.navigate({ to: "/trash" });
    fireEvent.click(await screen.findByRole("button", { name: "Empty trash" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("1 item will be deleted forever");
    fireEvent.click(within(dialog).getByRole("button", { name: "Empty trash" }));

    expect(await screen.findByText("The trash is empty")).toBeInTheDocument();
    expect(server.trash.size).toBe(0);
  });
});

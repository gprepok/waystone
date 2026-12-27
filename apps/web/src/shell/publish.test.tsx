import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { router as appRouter } from "../router";
import { TEST_LIBRARY, fakeServer } from "../test/fakeServer";

function renderApp(path = "/") {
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

describe("publish player view", () => {
  it("publishes into a folder and remembers it", async () => {
    const server = fakeServer();
    renderApp();
    fireEvent.click(await screen.findByRole("button", { name: "Publish player view" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("DM notes, DM-only links and NPC stat blocks are left out");

    fireEvent.change(within(dialog).getByLabelText("Player view folder"), { target: { value: "D:/Share/players" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Publish" }));
    expect(await within(dialog).findByText("3 shared, 2 kept DM-only, 0 taken out since last time.")).toBeInTheDocument();
    expect(server.published).toEqual(["D:/Share/players"]);

    // Next time, the folder is filled in.
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Publish player view" }));
    expect(await within(await screen.findByRole("dialog")).findByDisplayValue("D:/Share/players")).toBeInTheDocument();
  });

  it("explains a refused folder", async () => {
    fakeServer();
    renderApp();
    fireEvent.click(await screen.findByRole("button", { name: "Publish player view" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Player view folder"), { target: { value: `${TEST_LIBRARY.path}/share` } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Publish" }));
    expect(await within(dialog).findByText("The player view must be a separate folder, outside the library")).toBeInTheDocument();
  });

  it("is in the command palette", async () => {
    fakeServer();
    renderApp();
    await screen.findByRole("button", { name: "Publish player view" });
    act(() => {
      fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    });
    fireEvent.change(await screen.findByPlaceholderText("Search pages, worlds, spells, monsters…"), { target: { value: "publish" } });
    fireEvent.click(await screen.findByRole("option", { name: /Publish player view/ }));
    expect(await screen.findByRole("dialog", { name: "Publish player view" })).toBeInTheDocument();
  });

  it("opens a player view read-only, without the publish button", async () => {
    fakeServer({ ...TEST_LIBRARY, name: "Forgotten Shores (player view)", readOnly: "player_view", playerView: { sourceId: TEST_LIBRARY.id, publishedAt: "2026-12-27T12:00:00Z" } });
    renderApp("/worlds");
    expect(await screen.findByText("Player view")).toBeInTheDocument();
    expect(screen.getByText(/Published by your DM on/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish player view" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New world" })).not.toBeInTheDocument();
  });
});

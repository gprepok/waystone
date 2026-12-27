import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updatePreferences } from "../preferences";
import { router as appRouter } from "../router";
import type { LibraryInfo } from "../storage";

const LIBRARY: LibraryInfo = {
  id: "01MAT744PTQMYV53X5KB9X7ASN",
  name: "Forgotten Shores",
  path: "C:/worlds",
  formatVersion: 2,
  supportedFormatVersion: 1,
  readOnly: "newer_format",
};

function mockServer(library: LibraryInfo | null) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/health") return Response.json({ status: "ok", app: "waystone", version: "0.0.1" });
      if (url === "/api/library") return Response.json({ open: !!library, library });
      if (url === "/api/library/recent") return Response.json([]);
      return new Response(null, { status: 404 });
    }),
  );
  vi.stubGlobal(
    "EventSource",
    class {
      onmessage = null;
      close() {}
    },
  );
}

function renderApp(path = "/") {
  const router = createRouter({
    routeTree: appRouter.routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  updatePreferences({ density: "comfortable", effects: null });
});

describe("AppShell", () => {
  it("shows navigation, server status and the welcome screen without a library", async () => {
    mockServer(null);
    renderApp();
    expect(await screen.findByRole("heading", { name: "Welcome to Waystone" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Main" });
    for (const label of ["Home", "Campaigns", "Characters", "NPCs & monsters", "Compendium", "Settings"]) {
      expect(nav).toHaveTextContent(label);
    }
    expect(await screen.findByText("Local server online · v0.0.1")).toBeInTheDocument();
    expect(screen.getAllByText("No library open").length).toBeGreaterThan(0);
  });

  it("warns that a library from a newer app is read-only", async () => {
    mockServer(LIBRARY);
    renderApp();
    expect(await screen.findByText("This library is read-only")).toBeInTheDocument();
    expect(screen.getAllByText("Forgotten Shores").length).toBeGreaterThan(0);
  });

  it("opens the command palette with Ctrl+K and navigates", async () => {
    mockServer(null);
    const router = renderApp();
    await screen.findByRole("heading", { name: "Welcome to Waystone" });

    act(() => {
      fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    });
    const input = await screen.findByPlaceholderText("Search pages, worlds, spells, monsters…");
    fireEvent.change(input, { target: { value: "settings" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/settings");
  });

  it("switches density from settings", async () => {
    mockServer(null);
    renderApp("/settings");
    fireEvent.click(await screen.findByLabelText("Compact"));
    expect(document.documentElement.dataset.density).toBe("compact");
  });
});

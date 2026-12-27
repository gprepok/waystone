import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { router as appRouter } from "../router";
import type { LibraryInfo } from "../storage";

const library = (id: string, name: string, path: string): LibraryInfo => ({ id, name, path, formatVersion: 1, supportedFormatVersion: 1, readOnly: null });
const SHORES = library("01MAT744PTQMYV53X5KB9X7ASN", "Forgotten Shores", "C:/worlds");
const DEMO = library("01MAT744PTQMYV53X5KB9X7ASP", "Demo Library", "C:/demo");

/** A server with two libraries: one open, both in the recent list. */
function mockServer() {
  let open: LibraryInfo | null = SHORES;
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (url === "/api/health") return Response.json({ status: "ok", app: "waystone", version: "0.0.1" });
      if (url === "/api/library") return Response.json({ open: !!open, library: open });
      if (url === "/api/library/recent") return Response.json([SHORES, DEMO].map(({ name, path }) => ({ name, path })));
      if (url === "/api/library/open" && method === "POST") {
        const { path } = JSON.parse(String(init?.body)) as { path: string };
        calls.push(`open ${path}`);
        open = [SHORES, DEMO].find((l) => l.path === path) ?? null;
        return open ? Response.json(open) : Response.json({ error: "not_a_library", message: "No library here" }, { status: 404 });
      }
      if (url === "/api/library/close" && method === "POST") {
        calls.push("close");
        open = null;
        return new Response(null, { status: 204 });
      }
      if (url.startsWith("/api/docs")) return Response.json([]);
      return new Response(null, { status: 404 });
    }),
  );
  vi.stubGlobal("EventSource", class { onmessage = null; close() {} }); // prettier-ignore
  return calls;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

/** Radix opens a dropdown on Enter from its trigger. */
const openMenu = async (name: string) => fireEvent.keyDown(await screen.findByRole("button", { name: `Library: ${name}. Switch library` }), { key: "Enter" });

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); // prettier-ignore
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("library switcher", () => {
  it("switches to a recent library and goes back to Home", async () => {
    const calls = mockServer();
    const router = renderApp("/settings");
    await openMenu("Forgotten Shores");
    const demo = await screen.findByRole("menuitem", { name: /Demo Library/ });
    expect(screen.queryByRole("menuitem", { name: /Forgotten Shores/ })).not.toBeInTheDocument(); // the open one isn't offered
    fireEvent.click(demo);
    expect(await screen.findByRole("button", { name: "Library: Demo Library. Switch library" })).toBeInTheDocument();
    expect(calls).toEqual(["open C:/demo"]);
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });

  it("closes the library, back to the welcome screen", async () => {
    const calls = mockServer();
    renderApp("/");
    await openMenu("Forgotten Shores");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Close library" }));
    expect(await screen.findByRole("heading", { name: "Welcome to Waystone" })).toBeInTheDocument();
    expect(calls).toEqual(["close"]);
  });

  it("opens another library by its path", async () => {
    const calls = mockServer();
    renderApp("/");
    await openMenu("Forgotten Shores");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Open another library…" }));
    fireEvent.change(await screen.findByLabelText("Folder path"), { target: { value: "C:/demo" } });
    fireEvent.click(screen.getByRole("button", { name: "Open library" }));
    expect(await screen.findByRole("button", { name: "Library: Demo Library. Switch library" })).toBeInTheDocument();
    expect(calls).toEqual(["open C:/demo"]);
  });
});

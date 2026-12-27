import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../content/api";
import { router as appRouter } from "../../router";
import { packInfo, srdEntries } from "../../test/srdPack";

const spells = srdEntries("spells") as unknown as { key: string; name: string; level: number; school: string; classes: string[] }[];

function contentServer() {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(url);
      if (url === "/api/health") return Response.json({ status: "ok", app: "waystone", version: "0.0.1" });
      if (url === "/api/library") return Response.json({ open: false, library: null });
      if (url === "/api/library/recent") return Response.json([]);
      if (url === "/api/packs") return Response.json([{ ...packInfo, kinds: { spells: spells.length } }]);
      if (url === "/api/packs/srd-5.2/index")
        return Response.json(spells.map((s) => ({ key: s.key, kind: "spells", name: s.name, level: s.level, school: s.school, classes: s.classes })));
      if (url === "/api/packs/srd-5.2/kinds/spells") return Response.json(spells);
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

describe("compendium", () => {
  it("shows categories with counts and the SRD attribution", async () => {
    contentServer();
    renderApp("/compendium");
    expect(await screen.findByText("Spells")).toBeInTheDocument();
    expect(screen.getByText("339 entries")).toBeInTheDocument();
    expect(screen.getByText(/This work includes material from the System Reference Document 5\.2\.1/)).toBeInTheDocument();
  });

  it("searches and opens an entry", async () => {
    const calls = contentServer();
    const router = renderApp("/compendium");
    fireEvent.change(await screen.findByLabelText("Search the compendium"), { target: { value: "firebal" } });
    fireEvent.click(await screen.findByRole("link", { name: /^Fireball/ }));

    expect(await screen.findByRole("heading", { name: "Fireball" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/compendium/spells/fireball");
    expect(screen.getByText("Level 3 Evocation", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("150 feet")).toBeInTheDocument();
    expect(screen.getByText(/System Reference Document 5\.2\.1, page \d+ · CC-BY-4\.0/)).toBeInTheDocument();
    // The full spell list is loaded only when an entry is opened, and only once.
    expect(calls.filter((c) => c.endsWith("/kinds/spells"))).toHaveLength(1);
  });

  it("filters a category, keeping the filters in the URL", async () => {
    contentServer();
    const router = renderApp("/compendium/spells");
    expect(await screen.findByText("339 entries")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Level"), { target: { value: "9" } });
    fireEvent.change(screen.getByLabelText("Class"), { target: { value: "Wizard" } });
    const expected = spells.filter((s) => s.level === 9 && s.classes.includes("Wizard")).length;
    expect(await screen.findByText(`${expected} of 339`)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Wish/ })).toBeInTheDocument();
    expect(router.state.location.search).toMatchObject({ level: "9", class: "Wizard" });

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByText("339 entries")).toBeInTheDocument();
  });

  it("explains unknown entries", async () => {
    contentServer();
    renderApp("/compendium/spells/not-a-spell");
    expect(await screen.findByText("This entry isn't in the compendium.")).toBeInTheDocument();
  });

  it("finds compendium entries from Ctrl+K", async () => {
    contentServer();
    const router = renderApp("/");
    await screen.findByRole("heading", { name: "Welcome to Waystone" });
    act(() => {
      fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    });
    const input = await screen.findByPlaceholderText("Search pages, worlds, spells, monsters…");
    fireEvent.change(input, { target: { value: "wish" } });
    const option = await screen.findByRole("option", { name: /^Wish\s*Spells · Level 9/ });
    fireEvent.click(option);
    expect(await screen.findByRole("heading", { name: "Wish" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/compendium/spells/wish");
  });
});

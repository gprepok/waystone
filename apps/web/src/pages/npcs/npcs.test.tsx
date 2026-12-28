import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { type Dnd5eMonster, validateDocument } from "@waystone/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../content/api";
import { monsterToStats } from "../../data/npcs";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";
import { srdEntries } from "../../test/srdPack";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const TS = "2026-12-27T10:00:00.000Z";
const monsters = srdEntries("monsters") as unknown as Dnd5eMonster[];

function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken Realms", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

const npcFiles = (server: ReturnType<typeof fakeServer>) => [...server.files.entries()].filter(([p]) => p.startsWith(`${WORLD_DIR}/entities/npcs/`));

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

describe("monsterToStats", () => {
  it("turns every SRD monster into a valid NPC stat block", () => {
    for (const m of monsters) {
      const doc = {
        kind: "npc", schemaVersion: 1, id: "01ARYZ6S41041061050R3GG28D", worldId: WORLD_ID, name: m.name,
        category: "creature", source: m.key, stats: monsterToStats(m), visibility: "dm", createdAt: TS, updatedAt: TS,
      }; // prettier-ignore
      const result = validateDocument("npc", doc);
      expect(result, `${m.name}: ${JSON.stringify(result.ok ? "" : result.issues)}`).toMatchObject({ ok: true });
    }
  });

  it("keeps the printed texts and saves that differ from the modifier", () => {
    const dragon = monsters.find((m) => m.name === "Adult Red Dragon") as Dnd5eMonster;
    const stats = monsterToStats(dragon);
    expect(stats).toMatchObject({
      creature: "Huge Dragon (Chromatic), Chaotic Evil",
      armorClass: "19",
      hitPoints: "256 (19d12 + 133)",
      abilities: { str: 27, dex: 10, con: 25, int: 16, wis: 13, cha: 23 },
      saves: { dex: 6, wis: 7 }, // the others equal their modifiers
    });
    expect(stats.actions).toContain("***Rend.*** *Melee Attack Roll:* +14");
    expect(stats.legendaryActions).toContain("***Pounce.***");
  });
});

describe("NPCs & monsters", () => {
  it("adds a creature from a compendium stat block, then renames and edits it", async () => {
    const server = seed();
    renderApp("/bestiary");
    fireEvent.click(await screen.findByRole("button", { name: "New NPC or creature" }));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByRole("option", { name: /^Bandit Captain/ });
    fireEvent.change(within(dialog).getByLabelText("Start from a monster"), { target: { value: "srd-5.2:monster:bandit-captain" } });
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Bandit Captain");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Captain Vex" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add" }));

    expect(await screen.findByRole("heading", { name: "Captain Vex", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Stat block of Captain Vex" })).toBeInTheDocument();
    // Named from the compendium's index, which may still be loading.
    expect(await screen.findByRole("link", { name: "Bandit Captain" })).toHaveAttribute("href", "/compendium/monsters/bandit-captain");
    const [[path, file] = []] = npcFiles(server);
    expect(file?.data).toMatchObject({ kind: "npc", name: "Captain Vex", category: "npc", source: "srd-5.2:monster:bandit-captain", status: "alive" });

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Attitude"), { target: { value: "hostile" } });
    fireEvent.change(screen.getByLabelText("Hit Points"), { target: { value: "80 (12d8 + 26)" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("80 (12d8 + 26)")).toBeInTheDocument();
    expect(screen.getByText("Hostile")).toBeInTheDocument();
    expect(server.files.get(path ?? "")?.data).toMatchObject({ attitude: "hostile", stats: { hitPoints: "80 (12d8 + 26)" } });
  });

  it("adds a monster to a world from its compendium page", async () => {
    const server = seed();
    renderApp("/compendium/monsters/owlbear");
    fireEvent.click(await screen.findByRole("button", { name: "Add to a world as an NPC or creature" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Owlbear");
    expect(within(dialog).getByLabelText("Kind")).toHaveValue("creature");
    fireEvent.click(within(dialog).getByRole("button", { name: "Add" }));

    // The new creature's page (the compendium page has an "Owlbear" heading too).
    expect(await screen.findByText("Stat block copied from")).toBeInTheDocument();
    expect(npcFiles(server)[0]?.[1].data).toMatchObject({ category: "creature", source: "srd-5.2:monster:owlbear" });
  });

  it("writes a stat block from scratch and lists NPCs on their world", async () => {
    const server = seed();
    const id = "01ARYZ6S41041061050R3GG28E";
    server.put(`${WORLD_DIR}/entities/npcs/${id}.json`, {
      kind: "npc", schemaVersion: 1, id, worldId: WORLD_ID, name: "Old Maren", category: "npc", summary: "Keeps the lighthouse.",
      visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    const router = renderApp(`/worlds/${WORLD_ID}?tab=npcs`);
    fireEvent.click(await screen.findByRole("link", { name: /Old Maren/ }));
    expect(await screen.findByText(/No stat block yet/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/bestiary/${id}`);

    fireEvent.click(screen.getByRole("button", { name: "Write my own" }));
    fireEvent.change(await screen.findByLabelText("Armor Class"), { target: { value: "11" } });
    fireEvent.change(screen.getByLabelText("Wis"), { target: { value: "16" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const block = await screen.findByRole("article", { name: "Stat block of Old Maren" });
    expect(within(block).getByText("11")).toBeInTheDocument();
    expect(server.files.get(`${WORLD_DIR}/entities/npcs/${id}.json`)?.data.stats).toEqual({
      armorClass: "11",
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 },
    });
  });
});

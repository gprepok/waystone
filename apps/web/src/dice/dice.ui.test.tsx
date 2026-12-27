import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../content/api";
import { clearRulesCache } from "../content/rules";
import { router as appRouter } from "../router";
import { TEST_LIBRARY, fakeServer } from "../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const CHARACTER_ID = "01ARYZ6S41041061050R3GG28D";
const CAMPAIGN_DIR = `worlds/sunken-${WORLD_ID}/campaigns/crown-${CAMPAIGN_ID}`;
const TS = "2026-12-27T10:00:00.000Z";

function seed(library = TEST_LIBRARY) {
  const server = fakeServer(library);
  server.put(`worlds/sunken-${WORLD_ID}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/campaign.json`, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/characters/${CHARACTER_ID}.json`, {
    kind: "character", schemaVersion: 1, id: CHARACTER_ID, campaignId: CAMPAIGN_ID, name: "Bryn",
    system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
    build: {
      abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
      classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }],
    },
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

/** Make the dice come up with these faces, in order (any sides). */
function dice(...faces: number[]) {
  let i = 0;
  vi.spyOn(crypto, "getRandomValues").mockImplementation(((array: Uint32Array) => {
    array[0] = (faces[i++ % faces.length] ?? 1) - 1;
    return array;
  }) as unknown as typeof crypto.getRandomValues);
}

beforeEach(() => {
  clearContentCache();
  clearRulesCache();
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  try {
    localStorage.clear();
  } catch {
    // no storage
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("dice tray", () => {
  it("rolls quick dice and expressions, and logs them to the campaign", async () => {
    const server = seed();
    renderApp("/");
    fireEvent.click(await screen.findByRole("button", { name: "Dice" }));
    const tray = await screen.findByRole("dialog", { name: "Dice" });
    await within(tray).findByRole("option", { name: "The Drowned Crown" });

    dice(4);
    fireEvent.click(within(tray).getByRole("button", { name: "Roll a d6" }));
    expect(await within(tray).findAllByLabelText("Total 4")).not.toHaveLength(0);

    dice(3, 5);
    fireEvent.change(within(tray).getByLabelText("Dice"), { target: { value: "2d6+3" } });
    fireEvent.click(within(tray).getByRole("button", { name: "Roll" }));
    expect(await within(tray).findAllByLabelText("Total 11")).not.toHaveLength(0);

    await vi.waitFor(() =>
      expect(server.events.map((e) => [e.stream, e.type, e.data.expression, e.data.total])).toEqual([
        [CAMPAIGN_DIR, "roll", "1d6", 4],
        [CAMPAIGN_DIR, "roll", "2d6 + 3", 11],
      ]),
    );
    // Shown once each in the history, though both the log and this window know them.
    const history = within(tray).getByRole("list", { name: "Recent rolls" });
    await vi.waitFor(() => expect(within(history).getAllByRole("listitem")).toHaveLength(2));
  });

  it("explains a bad expression", async () => {
    seed();
    renderApp("/");
    fireEvent.click(await screen.findByRole("button", { name: "Dice" }));
    const tray = await screen.findByRole("dialog", { name: "Dice" });
    fireEvent.change(within(tray).getByLabelText("Dice"), { target: { value: "3d6kh4" } });
    fireEvent.click(within(tray).getByRole("button", { name: "Roll" }));
    expect(await within(tray).findByText("Keep between 1 and 3 of 3d6.")).toBeInTheDocument();
  });

  it("rolls from the character sheet, with Advantage on Shift-click", async () => {
    const server = seed();
    renderApp(`/characters/${CHARACTER_ID}`);
    dice(20);
    // Arcana: Int +2, proficiency +2.
    fireEvent.click(await screen.findByRole("button", { name: "Roll Arcana" }));
    const tray = await screen.findByRole("dialog", { name: "Dice" });
    expect(await within(tray).findAllByText("Natural 20")).not.toHaveLength(0); // the latest roll and the history
    dice(3, 17);
    fireEvent.click(screen.getByRole("button", { name: "Roll Dexterity save" }), { shiftKey: true });
    await vi.waitFor(() =>
      expect(server.events.map((e) => [e.data.label, e.data.expression, e.data.total, e.data.characterId])).toEqual([
        ["Bryn: Arcana", "1d20 + 4", 24, CHARACTER_ID],
        ["Bryn: Dexterity save (Advantage)", "2d20kh1 + 2", 19, CHARACTER_ID],
      ]),
    );
    expect(server.events.every((e) => e.stream === CAMPAIGN_DIR)).toBe(true);
  });

  it("rolls but doesn't log in a read-only library", async () => {
    const server = seed({ ...TEST_LIBRARY, readOnly: "player_view" });
    renderApp("/");
    fireEvent.click(await screen.findByRole("button", { name: "Dice" }));
    const tray = await screen.findByRole("dialog", { name: "Dice" });
    expect(within(tray).getByText("This library is read-only: rolls aren't saved.")).toBeInTheDocument();
    dice(5);
    fireEvent.click(within(tray).getByRole("button", { name: "Roll a d8" }));
    expect(await within(tray).findAllByLabelText("Total 5")).not.toHaveLength(0);
    expect(server.events).toEqual([]);
  });
});

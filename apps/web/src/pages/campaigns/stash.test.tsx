import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { validateDocument } from "@waystone/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../content/api";
import { clearRulesCache } from "../../content/rules";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const MIRA = "01ARYZ6S41041061050R3GG28D";
const TOBIN = "01ARYZ6S41041061050R3GG28F";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const CAMPAIGN_DIR = `${WORLD_DIR}/campaigns/crown-${CAMPAIGN_ID}`;
const CAMPAIGN_PATH = `${CAMPAIGN_DIR}/campaign.json`;
const MIRA_PATH = `${CAMPAIGN_DIR}/characters/${MIRA}.json`;
const TOBIN_PATH = `${CAMPAIGN_DIR}/characters/${TOBIN}.json`;
const TS = "2027-01-02T10:00:00.000Z";

const character = (id: string, name: string, equipment: unknown[]) => ({
  kind: "character", schemaVersion: 1, id, campaignId: CAMPAIGN_ID, name,
  system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
  build: {
    abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
    classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }],
    equipment,
  },
}); // prettier-ignore

/** A campaign whose stash holds 100 gp, two spears and a Cloak of Protection. */
function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, { kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS });
  server.put(CAMPAIGN_PATH, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
    stash: {
      coins: { gp: 100 },
      items: [
        { id: "sp", item: "srd-5.2:item:spear", quantity: 2 },
        { id: "ck", item: "srd-5.2:magic-item:cloak-of-protection", quantity: 1 },
      ],
    },
  }); // prettier-ignore
  server.put(MIRA_PATH, character(MIRA, "Mira", [{ name: "GP", quantity: 5 }]));
  server.put(TOBIN_PATH, character(TOBIN, "Tobin", []));
  return server;
}

function renderApp(path: string) {
  cleanup();
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const stash = (server: ReturnType<typeof fakeServer>) => server.files.get(CAMPAIGN_PATH)!.data.stash as Record<string, unknown> & { items?: Record<string, unknown>[]; coins?: Record<string, number>; history?: Record<string, unknown>[] };
const equipment = (server: ReturnType<typeof fakeServer>, path: string) => (server.files.get(path)!.data.build as { equipment?: Record<string, unknown>[] }).equipment;

beforeEach(() => {
  clearContentCache();
  clearRulesCache();
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the party stash", () => {
  it("is carried, given, split, spent and sold from the campaign's Party tab", async () => {
    const server = seed();
    renderApp(`/campaigns/${CAMPAIGN_ID}?tab=party`);
    const spear = await screen.findByRole("row", { name: "Spear" });

    // Tobin carries the spears.
    fireEvent.keyDown(within(spear).getByRole("button", { name: "More for Spear" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit…" }));
    let dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Carried by"), { target: { value: `c:${TOBIN}` } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(stash(server).items![0]).toMatchObject({ item: "srd-5.2:item:spear", quantity: 2, carriedBy: TOBIN }));
    expect(await within(await screen.findByRole("row", { name: "Spear" })).findByText(/6 lb/)).toBeInTheDocument();

    // The cloak to Mira, attuned.
    fireEvent.click(within(await screen.findByRole("row", { name: "Cloak of Protection" })).getByRole("button", { name: "Give Cloak of Protection" }));
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("It needs attunement.")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Give" }));
    await vi.waitFor(() => expect(equipment(server, MIRA_PATH)).toContainEqual({ item: "srd-5.2:magic-item:cloak-of-protection", quantity: 1, attuned: true }));
    await vi.waitFor(() => expect(stash(server).items).toHaveLength(1));

    // 100 gp split between both: 50 each.
    fireEvent.click(await screen.findByRole("button", { name: "Split coins…" }));
    dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Split" }));
    await vi.waitFor(() => expect(equipment(server, MIRA_PATH)).toContainEqual({ name: "GP", quantity: 55 }));
    await vi.waitFor(() => expect(equipment(server, TOBIN_PATH)).toEqual([{ name: "GP", quantity: 50 }]));
    await vi.waitFor(() => expect(stash(server).coins).toEqual({}));

    // 20 gp in, 5 spent on rooms.
    fireEvent.click(await screen.findByRole("button", { name: "Coins" }));
    dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("GP"), { target: { value: "20" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Put in the stash" }));
    await vi.waitFor(() => expect(stash(server).coins).toEqual({ gp: 20 }));
    fireEvent.click(await screen.findByRole("button", { name: "Spend…" }));
    dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("GP (20)"), { target: { value: "5" } });
    fireEvent.change(within(dialog).getByLabelText("What for"), { target: { value: "Rooms at the inn" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Spend 5 gp" }));
    await vi.waitFor(() => expect(stash(server).coins).toEqual({ gp: 15 }));

    // Rubies, written in, then sold for 200 gp.
    fireEvent.click(await screen.findByRole("button", { name: "Item" }));
    dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Written in" }));
    fireEvent.change(within(dialog).getByLabelText("What it is"), { target: { value: "Rubies" } });
    fireEvent.change(within(dialog).getByLabelText("How many"), { target: { value: "4" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Put in the stash" }));
    fireEvent.keyDown(within(await screen.findByRole("row", { name: "Rubies" })).getByRole("button", { name: "More for Rubies" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Sold…" }));
    dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("For"), { target: { value: "200" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Sell" }));
    await vi.waitFor(() => expect(stash(server).coins).toEqual({ gp: 215 }));
    expect(stash(server).items!.map((x) => x.item ?? x.name)).toEqual(["srd-5.2:item:spear"]);

    // All of it in the history, newest first.
    expect(stash(server).history!.map((h) => h.kind)).toEqual(["given", "split", "in", "spent", "in", "sold"]);
    const history = await screen.findByRole("region", { name: "History" });
    expect(within(history).getByText("Sold 4 × Rubies for 200 gp")).toBeInTheDocument();
    expect(within(history).getByText("Spent 5 gp: Rooms at the inn")).toBeInTheDocument();
    expect(within(history).getByText("100 gp split between Mira, Tobin")).toBeInTheDocument();
    for (const [kind, path] of [["campaign", CAMPAIGN_PATH], ["character", MIRA_PATH], ["character", TOBIN_PATH]] as const) {
      expect(validateDocument(kind, server.files.get(path)!.data)).toMatchObject({ ok: true });
    }

    // On Tobin's sheet: the spears count towards what he carries.
    renderApp(`/characters/${TOBIN}`);
    expect(await screen.findByText("6 lb of it party stash", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("2 × Spear", { exact: false })).toBeInTheDocument();
  });

  it("takes an item from a character's equipment into the stash", async () => {
    const server = seed();
    server.put(MIRA_PATH, character(MIRA, "Mira", [{ item: "srd-5.2:item:rope", quantity: 1 }]));
    renderApp(`/campaigns/${CAMPAIGN_ID}?tab=party`);
    fireEvent.click(await screen.findByRole("button", { name: "Item" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "From a character" }));
    fireEvent.change(await within(dialog).findByLabelText("Item"), { target: { value: "0" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Put in the stash" }));
    await vi.waitFor(() => expect(stash(server).items).toContainEqual(expect.objectContaining({ item: "srd-5.2:item:rope", quantity: 1, carriedBy: MIRA })));
    await vi.waitFor(() => expect(equipment(server, MIRA_PATH)).toEqual([]));
  });
});

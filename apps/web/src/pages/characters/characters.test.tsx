import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { validateDocument } from "@waystone/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../content/api";
import { clearRulesCache } from "../../content/rules";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const PLAYER_ID = "01ARYZ6S41041061050R3GG28C";
const CAMPAIGN_DIR = `worlds/sunken-${WORLD_ID}/campaigns/crown-${CAMPAIGN_ID}`;
const TS = "2026-12-27T10:00:00.000Z";

function seed() {
  const server = fakeServer();
  server.put(`worlds/sunken-${WORLD_ID}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/campaign.json`, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/players/${PLAYER_ID}.json`, {
    kind: "player", schemaVersion: 1, id: PLAYER_ID, name: "Alex", active: true, createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const characterFile = (server: ReturnType<typeof fakeServer>) =>
  [...server.files.entries()].find(([p]) => p.startsWith(`${CAMPAIGN_DIR}/characters/`));

const check = (label: string) => fireEvent.click(screen.getByLabelText(label));
const choose = (label: string, value: string) => {
  const select = screen.getByLabelText(label) as HTMLSelectElement;
  const option = [...select.options].find((o) => o.text === value || o.value === value);
  if (!option) throw new Error(`No option ${value} in ${label}: ${[...select.options].map((o) => o.text).join(", ")}`);
  fireEvent.change(select, { target: { value: option.value } });
};
/** Go to a builder step and wait for it to show. */
async function step(name: string) {
  fireEvent.click(within(screen.getByRole("navigation", { name: "Builder steps" })).getByRole("button", { name: new RegExp(name) }));
  await screen.findByRole("heading", { name, level: 2 });
}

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

describe("characters", () => {
  it("builds a level 1 Fighter step by step and shows the sheet", async () => {
    const server = seed();
    const router = renderApp(`/campaigns/${CAMPAIGN_ID}?tab=party`);

    // Create from the campaign page.
    fireEvent.click(await screen.findByRole("button", { name: "New character" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Mirel" } });
    await within(dialog).findByRole("option", { name: "Fighter" });
    fireEvent.change(within(dialog).getByLabelText("Class"), { target: { value: "srd-5.2:class:fighter" } });
    fireEvent.change(within(dialog).getByLabelText("Species (race)"), { target: { value: "srd-5.2:species:human" } });
    fireEvent.change(within(dialog).getByLabelText("Player"), { target: { value: PLAYER_ID } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create and build" }));

    // Class step.
    expect(await screen.findByRole("heading", { name: "Class", level: 2 })).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(/^\/characters\/[0-9A-Z]{26}\/build$/);
    expect(screen.getByText(/choices left/)).toBeInTheDocument();
    check("History");
    check("Survival");
    choose("Fighting Style", "Defense");
    check("Longsword (Sap)");
    check("Shortbow (Vex)");
    check("Greatsword (Graze)");

    // Origin step.
    await step("Origin");
    choose("Background", "Soldier");
    choose("Increase by 2", "Strength");
    choose("Increase by 1", "Constitution");
    // Chosen in the create dialog already.
    expect((screen.getByLabelText("Species (race)") as HTMLSelectElement).value).toBe("srd-5.2:species:human");
    choose("Size", "Medium");
    check("Perception");
    choose("Versatile: Origin feat", "Alert");

    // Ability scores: the suggested Standard Array for a Fighter is kept.
    await step("Ability scores");
    expect(screen.getByText("Standard Array (15, 14, 13, 12, 10, 8)", { selector: "option:checked" })).toBeInTheDocument();

    // Equipment: the class's option A (Chain Mail, Greatsword...).
    await step("Equipment");
    choose("Fighter option", "A");
    expect(await screen.findByText("Chain Mail", { selector: "li > span" })).toBeInTheDocument();

    await step("Details");
    choose("Alignment", "Neutral Good");

    expect(screen.getByText("Everything checks out.")).toBeInTheDocument();
    const summary = screen.getByRole("complementary", { name: "Character so far" });
    const fact = (label: string) => within(summary).getByText(label, { selector: "span" }).nextElementSibling?.textContent;
    expect(fact("AC")).toBe("17"); // Chain Mail 16 + Defense 1
    expect(fact("HP")).toBe("12"); // d10 10 + Con 2
    expect(fact("Initiative")).toBe("+3"); // Dex 1 + Alert 2

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();

    const [, file] = characterFile(server) ?? [];
    expect(validateDocument("character", file?.data)).toMatchObject({ ok: true });
    expect(file?.data).toMatchObject({
      name: "Mirel",
      playerId: PLAYER_ID,
      details: { alignment: "Neutral Good" },
      build: {
        background: { key: "srd-5.2:background:soldier", abilityIncreases: { str: 2, con: 1 } },
        species: { key: "srd-5.2:species:human", size: "Medium", skills: ["perception"] },
      },
    });

    // The sheet.
    fireEvent.click(screen.getByRole("link", { name: "Character sheet" }));
    expect(await screen.findByRole("heading", { name: "Attacks" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Mirel", level: 1 })).toBeInTheDocument();
    // Class and species names come from the compendium index, which may still be loading.
    expect(await screen.findByText((_, el) => el?.tagName === "P" && el.textContent === "Level 1 Human Fighter · Neutral Good")).toBeInTheDocument();
    expect(screen.getByText(/played by Alex/)).toBeInTheDocument();
    expect(screen.getByText("12 /")).toBeInTheDocument();
    expect(screen.getByText("Greatsword")).toBeInTheDocument();
    // Class resources from the Fighter table at level 1.
    const resources = screen.getByRole("heading", { name: "Class resources" }).parentElement?.parentElement as HTMLElement;
    expect(resources).toHaveTextContent("Second Wind2");
    expect(resources).toHaveTextContent("Weapon Mastery3");
  }, 20_000); // a long journey through six steps

  it("tracks damage, healing and a long rest on the sheet", async () => {
    const server = seed();
    const id = "01ARYZ6S41041061050R3GG28D";
    const path = `${CAMPAIGN_DIR}/characters/${id}.json`;
    server.put(path, {
      kind: "character", schemaVersion: 1, id, campaignId: CAMPAIGN_ID, name: "Bryn",
      system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
      build: {
        abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
        classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }],
      },
    }); // prettier-ignore
    renderApp(`/characters/${id}`);

    expect(await screen.findByText("8 /")).toBeInTheDocument(); // d6 6 + Con 2
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Damage" }));
    expect(await screen.findByText("3 /")).toBeInTheDocument();
    expect(server.files.get(path)?.data.state).toEqual({ hitPoints: 3 });

    // Spend a level 1 slot (a level 1 Wizard has two).
    fireEvent.click(screen.getByRole("button", { name: "Level 1 slot 1, available" }));
    expect(await screen.findByRole("button", { name: "Level 1 slot 1, used" })).toBeInTheDocument();
    expect(server.files.get(path)?.data.state).toEqual({ hitPoints: 3, spellSlotsSpent: { "1": 1 } });

    fireEvent.click(screen.getByRole("button", { name: "Long rest" }));
    expect(await screen.findByText("8 /")).toBeInTheDocument();
    expect(server.files.get(path)?.data.state).toEqual({});
  });

  it("lists characters by campaign on the Characters page", async () => {
    const server = seed();
    server.put(`${CAMPAIGN_DIR}/characters/01ARYZ6S41041061050R3GG28D.json`, {
      kind: "character", schemaVersion: 1, id: "01ARYZ6S41041061050R3GG28D", campaignId: CAMPAIGN_ID, playerId: PLAYER_ID, name: "Bryn",
      system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
      build: {
        abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
        species: { key: "srd-5.2:species:elf" },
        classes: [{ key: "srd-5.2:class:wizard", level: 3 }],
      },
    }); // prettier-ignore
    renderApp("/characters");
    expect(await screen.findByRole("heading", { name: "The Drowned Crown" })).toBeInTheDocument();
    expect(await screen.findByText("Level 3 Elf Wizard")).toBeInTheDocument();
    expect(screen.getByText("Alex")).toBeInTheDocument();
  });

  it("applies conditions and Exhaustion from the sheet", async () => {
    const server = seed();
    const id = "01ARYZ6S41041061050R3GG28E";
    const path = `${CAMPAIGN_DIR}/characters/${id}.json`;
    server.put(path, {
      kind: "character", schemaVersion: 1, id, campaignId: CAMPAIGN_ID, name: "Bryn",
      system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
      build: {
        abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
        classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }],
      },
    }); // prettier-ignore
    renderApp(`/characters/${id}`);
    const speed = async () => (await screen.findByText("Speed", { selector: "span" })).parentElement?.textContent;
    await screen.findByRole("heading", { name: "Attacks" });
    expect(await speed()).toContain("30");

    fireEvent.click(screen.getByRole("button", { name: "Grappled" }));
    await vi.waitFor(async () => expect(await speed()).toContain("0ft."));
    expect(server.files.get(path)?.data.state).toEqual({ conditions: ["Grappled"] });

    fireEvent.click(screen.getByRole("button", { name: "Grappled" }));
    fireEvent.change(screen.getByLabelText("Exhaustion level"), { target: { value: "1" } });
    expect(await screen.findByText("Exhaustion 1")).toBeInTheDocument();
    await vi.waitFor(async () => expect(await speed()).toContain("25"));
    expect(server.files.get(path)?.data.state).toEqual({ exhaustion: 1 });
  });

  it("adds an attuned magic item in the builder", async () => {
    const server = seed();
    const id = "01ARYZ6S41041061050R3GG28F";
    const path = `${CAMPAIGN_DIR}/characters/${id}.json`;
    server.put(path, {
      kind: "character", schemaVersion: 1, id, campaignId: CAMPAIGN_ID, name: "Bryn",
      system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
      build: {
        abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
        classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }],
      },
    }); // prettier-ignore
    renderApp(`/characters/${id}/build?step=equipment`);
    await screen.findByRole("heading", { name: "Equipment", level: 2 });
    const summary = screen.getByRole("complementary", { name: "Character so far" });
    const fact = (label: string) => within(summary).getByText(label, { selector: "span" }).nextElementSibling?.textContent;
    expect(fact("AC")).toBe("12");

    choose("Add a magic item", "Ring of Protection");
    fireEvent.click(screen.getAllByRole("button", { name: "Add" })[1] as HTMLElement);
    expect(await screen.findByText("Attuned to 0 of 3 magic items", { exact: false })).toBeInTheDocument();
    expect(fact("AC")).toBe("12"); // not attuned yet: no effect
    fireEvent.click(screen.getByLabelText("Attuned"));
    expect(fact("AC")).toBe("13");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(server.files.get(path)?.data.build).toMatchObject({
        equipment: [{ item: "srd-5.2:magic-item:ring-of-protection", quantity: 1, equipped: true, attuned: true }],
      }),
    );
  });

  it("fills a Wizard's spellbook, then prepares from it", async () => {
    const server = seed();
    const id = "01ARYZ6S41041061050R3GG28G";
    const path = `${CAMPAIGN_DIR}/characters/${id}.json`;
    server.put(path, {
      kind: "character", schemaVersion: 1, id, campaignId: CAMPAIGN_ID, name: "Bryn",
      system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
      build: {
        abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
        classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }],
      },
    }); // prettier-ignore
    renderApp(`/characters/${id}/build?step=spells`);
    expect(await screen.findByRole("group", { name: "Spellbook" })).toBeInTheDocument();
    for (const spell of ["Magic Missile", "Shield", "Detect Magic", "Sleep", "Mage Armor", "Find Familiar"]) check(spell);
    const prepared = screen.getByRole("group", { name: "Wizard prepared spells" });
    for (const spell of ["Magic Missile", "Shield", "Sleep", "Mage Armor"]) fireEvent.click(within(prepared).getByLabelText(spell));
    expect(within(prepared).getByText("4 of 4 chosen")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => {
      const build = server.files.get(path)?.data.build as { spells?: { key: string; prepared?: boolean }[] } | undefined;
      const spells = build?.spells;
      expect(spells?.filter((x) => x.prepared).map((x) => x.key.split(":")[2]).sort()).toEqual(["mage-armor", "magic-missile", "shield", "sleep"]);
      expect(spells).toHaveLength(6);
    });
  });
});

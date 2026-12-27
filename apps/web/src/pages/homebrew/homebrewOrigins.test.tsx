import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../content/api";
import { clearRulesCache } from "../../content/rules";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const CHARACTER_ID = "01ARYZ6S41041061050R3GG28D";
const CAMPAIGN_DIR = `worlds/sunken-${WORLD_ID}/campaigns/crown-${CAMPAIGN_ID}`;
const TS = "2026-12-27T10:00:00.000Z";

const TOUGH = {
  kind: "dnd5e.feat", schemaVersion: 1, key: "homebrew:feat:tough", name: "Tough", category: "Origin", repeatable: false,
  description: "Your Hit Point maximum increases by 2 for every character level.", rules: { hitPointsPerLevel: 2 },
  source: { pack: "homebrew" }, visibility: "dm", createdAt: TS, updatedAt: TS,
}; // prettier-ignore
const LOOKOUT = {
  kind: "dnd5e.feat", schemaVersion: 1, key: "homebrew:feat:lookout", name: "Lookout", category: "Origin", repeatable: false,
  description: "You keep watch.", rules: { skills: { count: 1, options: ["perception", "survival"] } },
  source: { pack: "homebrew" }, visibility: "dm", createdAt: TS, updatedAt: TS,
}; // prettier-ignore
const FARMER = {
  kind: "dnd5e.background", schemaVersion: 1, key: "homebrew:background:farmer", name: "Farmer",
  abilityScores: ["Strength", "Constitution", "Wisdom"], feat: { text: "Lookout", name: "Lookout", key: "homebrew:feat:lookout" },
  skills: ["Animal Handling", "Nature"], tool: "Carpenter’s Tools",
  equipment: { text: "Choose A or B: (A) Sickle, Healer’s Kit, 30 GP; or (B) 50 GP", options: [{ id: "A", items: "Sickle, Healer’s Kit, 30 GP" }, { id: "B", items: "50 GP" }] },
  source: { pack: "homebrew" }, visibility: "dm", createdAt: TS, updatedAt: TS,
}; // prettier-ignore

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const change = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const choose = (label: string, text: string) => {
  const select = screen.getByLabelText(label) as HTMLSelectElement;
  const option = [...select.options].find((o) => o.text === text || o.value === text);
  if (!option) throw new Error(`No option ${text} in ${label}: ${[...select.options].map((o) => o.text).join(", ")}`);
  fireEvent.change(select, { target: { value: option.value } });
};

async function create(button: string, name: string) {
  fireEvent.click(await screen.findByRole("button", { name: button }));
  change("Name", name);
  const submit = screen.getByRole("button", { name: "Create" });
  await vi.waitFor(() => expect(submit).toBeEnabled());
  fireEvent.click(submit);
  await screen.findByRole("button", { name: "Save" });
}

function seedCharacter(server: ReturnType<typeof fakeServer>, build: Record<string, unknown>) {
  server.put(`worlds/sunken-${WORLD_ID}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/campaign.json`, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/characters/${CHARACTER_ID}.json`, {
    kind: "character", schemaVersion: 1, id: CHARACTER_ID, campaignId: CAMPAIGN_ID, name: "Bryn",
    system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS, build,
  }); // prettier-ignore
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

describe("homebrew feats and backgrounds", () => {
  it("makes a feat with the rules the sheet uses", async () => {
    const server = fakeServer();
    renderApp("/homebrew");
    await create("New feat", "Tough");
    choose("Category", "General");
    expect(screen.getByLabelText("Prerequisite")).toHaveValue("Level 4+"); // the category's usual one
    change("What it does", "Your Hit Point maximum increases by 2 for every character level.");
    change("Extra Hit Points per level", "2");
    fireEvent.click(screen.getByLabelText("Adds the Proficiency Bonus to Initiative (like Alert)"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await vi.waitFor(() =>
      expect(server.files.get("packs/homebrew/feats/tough.json")?.data).toMatchObject({
        key: "homebrew:feat:tough",
        category: "General",
        prerequisite: "Level 4+",
        repeatable: false,
        rules: { hitPointsPerLevel: 2, initiativeAddsProficiency: true },
        visibility: "dm",
      }),
    );
    expect(await screen.findByText("Hit Point maximum +2 per level.")).toBeInTheDocument();
  }, 20_000);

  it("makes a background with a homebrew Origin feat", async () => {
    const server = fakeServer();
    server.put("packs/homebrew/feats/tough.json", TOUGH);
    renderApp("/homebrew");
    await create("New background", "Farmer");
    // The new background starts with Strength, Dexterity and Constitution.
    fireEvent.click(screen.getByLabelText("Dexterity"));
    fireEvent.click(screen.getByLabelText("Wisdom"));
    choose("Origin feat", "Tough (Homebrew)");
    // It starts with Insight and Perception.
    fireEvent.click(screen.getByLabelText("Insight"));
    fireEvent.click(screen.getByLabelText("Perception"));
    fireEvent.click(screen.getByLabelText("Animal Handling"));
    fireEvent.click(screen.getByLabelText("Nature"));
    change("Tool proficiency", "Carpenter’s Tools");
    change("Option A: items", "Sickle, Healer’s Kit, 30 GP");
    expect(screen.getByText("Choose A or B: (A) Sickle, Healer’s Kit, 30 GP; or (B) 50 GP")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await vi.waitFor(() =>
      expect(server.files.get("packs/homebrew/backgrounds/farmer.json")?.data).toMatchObject({
        abilityScores: ["Strength", "Constitution", "Wisdom"],
        feat: { text: "Tough", name: "Tough", key: "homebrew:feat:tough" },
        skills: ["Animal Handling", "Nature"],
        tool: "Carpenter’s Tools",
        equipment: { text: "Choose A or B: (A) Sickle, Healer’s Kit, 30 GP; or (B) 50 GP", options: [{ id: "A", items: "Sickle, Healer’s Kit, 30 GP" }, { id: "B", items: "50 GP" }] },
      }),
    );
  }, 20_000);

  it("offers a homebrew background in the builder, asking for its feat's skills", async () => {
    const server = fakeServer();
    server.put("packs/homebrew/feats/lookout.json", LOOKOUT);
    server.put("packs/homebrew/backgrounds/farmer.json", FARMER);
    seedCharacter(server, {
      abilityScores: { method: "manual", base: { str: 14, dex: 12, con: 14, int: 8, wis: 12, cha: 10 } },
      classes: [{ key: "srd-5.2:class:fighter", level: 1, skills: ["athletics", "intimidation"] }],
    });
    const path = `${CAMPAIGN_DIR}/characters/${CHARACTER_ID}.json`;
    renderApp(`/characters/${CHARACTER_ID}/build?step=origin`);
    await screen.findByRole("heading", { name: "Origin", level: 2 });
    choose("Background", "Farmer (Homebrew)");
    expect(await screen.findByText("Lookout: choose a skill proficiency")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Survival"));
    choose("Increase by 2", "Strength");
    choose("Increase by 1", "Constitution");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(server.files.get(path)?.data.build).toMatchObject({
        background: { key: "homebrew:background:farmer", abilityIncreases: { str: 2, con: 1 } },
        feats: [{ key: "homebrew:feat:lookout", source: "background", skills: ["survival"] }],
      }),
    );
  }, 20_000);

  it("counts a homebrew background and feat on the sheet", async () => {
    const server = fakeServer();
    server.put("packs/homebrew/feats/tough.json", TOUGH);
    server.put("packs/homebrew/backgrounds/farmer.json", { ...FARMER, feat: { text: "Tough", name: "Tough", key: TOUGH.key } });
    seedCharacter(server, {
      abilityScores: { method: "manual", base: { str: 14, dex: 12, con: 14, int: 8, wis: 12, cha: 10 } },
      background: { key: "homebrew:background:farmer", abilityIncreases: { str: 2, con: 1 } },
      classes: [{ key: "srd-5.2:class:fighter", level: 1, skills: ["athletics", "intimidation"] }],
      feats: [{ key: TOUGH.key, source: "background" }],
    });
    renderApp(`/characters/${CHARACTER_ID}`);
    // Fighter 1: d10 10 + Con 2 (15) + Tough 2.
    expect(await screen.findByText("14 /")).toBeInTheDocument();
    expect(screen.getAllByText(/^Tough/).length).toBeGreaterThan(0); // in the features and the Hit Points breakdown
  });
});

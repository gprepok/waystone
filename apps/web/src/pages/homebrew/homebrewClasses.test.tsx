import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Dnd5eClass } from "@waystone/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../content/api";
import { clearRulesCache } from "../../content/rules";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";
import { blankClass } from "./classParts";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const CHARACTER_ID = "01ARYZ6S41041061050R3GG28D";
const CAMPAIGN_DIR = `worlds/sunken-${WORLD_ID}/campaigns/crown-${CAMPAIGN_ID}`;
const TS = "2026-12-27T10:00:00.000Z";
const CLASS_PATH = "packs/homebrew/classes/runeweaver.json";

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

describe("homebrew classes and subclasses", () => {
  it("makes a spellcasting class with its own features and table column", async () => {
    const server = fakeServer();
    renderApp("/homebrew");
    await create("New class", "Runeweaver");
    // A new class starts as a d8 Strength class; make it an Intelligence caster.
    fireEvent.click(screen.getAllByLabelText("Strength")[0] as HTMLElement); // primary ability
    fireEvent.click(screen.getAllByLabelText("Intelligence")[0] as HTMLElement);
    choose("Hit Point Die", "d6");
    for (const a of ["Strength", "Constitution", "Intelligence", "Wisdom"]) fireEvent.click(screen.getAllByLabelText(a)[1] as HTMLElement); // saves
    choose("Casts spells", "Like the Wizard (full caster)");
    choose("Spellcasting ability", "Intelligence");
    fireEvent.click(screen.getByRole("button", { name: "Add a feature" }));
    change("Feature 1 name", "Rune Sight");
    change("Feature 1 text", "You can read any rune.");
    fireEvent.click(screen.getByRole("button", { name: "Add a column" }));
    change("Column 1 name", "Runes");
    change("Runes at level 1", "2");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await vi.waitFor(() => {
      const cls = server.files.get(CLASS_PATH)?.data as unknown as Dnd5eClass;
      expect(cls).toMatchObject({
        key: "homebrew:class:runeweaver",
        coreTraits: {
          primaryAbility: { text: "Intelligence", abilities: ["Intelligence"] },
          hitPointDie: { text: "D6 per Runeweaver level", die: 6 },
          savingThrows: { text: "Intelligence and Wisdom", abilities: ["Intelligence", "Wisdom"] },
        },
        rules: { spellcasting: { ability: "int", progression: "full" } },
      });
      expect(cls.featuresTable.columns.slice(0, 5).map((c) => c.name)).toEqual(["Level", "Proficiency Bonus", "Class Features", "Runes", "Cantrips"]);
      expect(cls.featuresTable.rows[0]!.slice(0, 6)).toEqual(["1", "+2", "Spellcasting, Rune Sight", "2", "3", "4"]);
      expect(cls.featuresTable.rows[2]![2]).toBe("Runeweaver Subclass");
    });
    // Its page shows the class as the compendium does.
    expect(await screen.findByText("D6 per Runeweaver level")).toBeInTheDocument();
  }, 30_000);

  it("adds a subclass to a homebrew class, at the class's subclass levels", async () => {
    const server = fakeServer();
    server.put(CLASS_PATH, { ...blankClass("Runeweaver", "runeweaver"), createdAt: TS, updatedAt: TS });
    renderApp("/homebrew");
    await create("New subclass", "Rune Keeper");
    choose("Class", "Runeweaver (Homebrew)");
    expect(await screen.findByText("This class gives subclass features at levels 3, 6, 10, 14.")).toBeInTheDocument();
    change("Tagline", "Guard the old words");
    fireEvent.click(screen.getByRole("button", { name: "Add a feature" }));
    change("Feature 1 name", "Keeper’s Ward");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(server.files.get("packs/homebrew/subclasses/rune-keeper.json")?.data).toMatchObject({
        class: "homebrew:class:runeweaver",
        tagline: "Guard the old words",
        features: [{ level: 3, name: "Keeper’s Ward", description: "" }],
      }),
    );
  }, 20_000);

  it("gives a character of a homebrew class its sheet, and offers its subclasses on levelling up", async () => {
    const server = fakeServer();
    server.put(CLASS_PATH, { ...blankClass("Runeweaver", "runeweaver"), createdAt: TS, updatedAt: TS });
    server.put("packs/homebrew/subclasses/rune-keeper.json", {
      kind: "dnd5e.subclass", schemaVersion: 1, key: "homebrew:subclass:rune-keeper", name: "Rune Keeper", class: "homebrew:class:runeweaver",
      tagline: "Guard the old words", features: [{ level: 3, name: "Keeper’s Ward", description: "You ward a rune." }],
      source: { pack: "homebrew" }, visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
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
        abilityScores: { method: "manual", base: { str: 15, dex: 12, con: 14, int: 10, wis: 12, cha: 8 } },
        classes: [{ key: "homebrew:class:runeweaver", level: 2, skills: ["athletics", "insight"] }],
      },
    }); // prettier-ignore
    renderApp(`/characters/${CHARACTER_ID}/level-up`);
    expect(await screen.findByText("From level 2 to level 3.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Choices/ }));
    choose("Subclass", "Rune Keeper");
    expect(await screen.findByText(/You ward a rune/)).toBeInTheDocument();
  }, 20_000);
});

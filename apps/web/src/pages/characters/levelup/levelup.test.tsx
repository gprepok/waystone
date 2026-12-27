import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { type Dnd5eCharacterBuild, validateDocument } from "@waystone/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../../content/api";
import { clearRulesCache } from "../../../content/rules";
import { router as appRouter } from "../../../router";
import { fakeServer } from "../../../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const CHARACTER_ID = "01ARYZ6S41041061050R3GG28D";
const CAMPAIGN_DIR = `worlds/sunken-${WORLD_ID}/campaigns/crown-${CAMPAIGN_ID}`;
const PATH = `${CAMPAIGN_DIR}/characters/${CHARACTER_ID}.json`;
const TS = "2026-12-27T10:00:00.000Z";

function seed(build: Dnd5eCharacterBuild, state?: Record<string, unknown>) {
  const server = fakeServer();
  server.put(`worlds/sunken-${WORLD_ID}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/campaign.json`, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(PATH, {
    kind: "character", schemaVersion: 1, id: CHARACTER_ID, campaignId: CAMPAIGN_ID, name: "Bryn",
    system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
    build, ...(state ? { state } : {}),
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const saved = (server: ReturnType<typeof fakeServer>) => server.files.get(PATH)?.data as { build: Dnd5eCharacterBuild; state?: { hitPoints?: number } };
const choose = (label: string, value: string) => {
  const select = screen.getByLabelText(label) as HTMLSelectElement;
  const option = [...select.options].find((o) => o.text === value || o.value === value);
  if (!option) throw new Error(`No option ${value} in ${label}: ${[...select.options].map((o) => o.text).join(", ")}`);
  fireEvent.change(select, { target: { value: option.value } });
};
async function step(name: string) {
  fireEvent.click(within(screen.getByRole("navigation", { name: "Level-up steps" })).getByRole("button", { name: new RegExp(name) }));
  await screen.findByRole("heading", { name, level: 2 });
}

const scores = { method: "manual", base: { str: 15, dex: 14, con: 14, int: 8, wis: 12, cha: 10 } } as const;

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

describe("level-up flow", () => {
  it("levels a Barbarian to 3 from the sheet: rolled Hit Points and a subclass", async () => {
    const server = seed({ abilityScores: scores, classes: [{ key: "srd-5.2:class:barbarian", level: 2 }] }, { hitPoints: 20 });
    renderApp(`/characters/${CHARACTER_ID}`);
    fireEvent.click(await screen.findByRole("link", { name: "Level up" }));
    expect(await screen.findByRole("heading", { name: "Level up Bryn" })).toBeInTheDocument();
    expect(screen.getByText("From level 2 to level 3.")).toBeInTheDocument();

    await step("Hit Points");
    choose("Hit Points", "Roll a d12");
    fireEvent.change(screen.getByLabelText("Your d12 roll"), { target: { value: "9" } });
    expect(screen.getByText("Hit Point maximum +11 (Constitution +2).")).toBeInTheDocument();

    await step("Choices");
    choose("Subclass", "Path of the Berserker");

    await step("Summary");
    expect(screen.getByText("Everything is chosen. Ready to level up.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reach level 3" }));
    await vi.waitFor(() => {
      const data = saved(server);
      expect(validateDocument("character", data)).toMatchObject({ ok: true });
      expect(data.build.classes).toEqual([{ key: "srd-5.2:class:barbarian", level: 3, subclass: "srd-5.2:subclass:path-of-the-berserker", hitPointRolls: [9] }]);
      expect(data.state?.hitPoints).toBe(31); // current Hit Points rise with the maximum
    });
    await vi.waitFor(() =>
      expect(server.events).toEqual([
        {
          stream: CAMPAIGN_DIR,
          type: "character.levelUp",
          data: { characterId: CHARACTER_ID, class: "srd-5.2:class:barbarian", classLevel: 3, level: 3, hitPoints: 11, subclass: "srd-5.2:subclass:path-of-the-berserker" },
        },
      ]),
    );
    expect(await screen.findByRole("link", { name: "Level up" })).toBeInTheDocument(); // back on the sheet
  }, 20_000);

  it("holds back the save until the level's choices are made", async () => {
    const server = seed({ abilityScores: scores, classes: [{ key: "srd-5.2:class:fighter", level: 3, subclass: "srd-5.2:subclass:champion" }] });
    renderApp(`/characters/${CHARACTER_ID}/level-up`);
    await screen.findByRole("heading", { name: "Level up Bryn" });

    await step("Summary");
    expect(screen.getByText("finish the Ability Score Improvement or choose a feat")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reach level 4" })).toBeDisabled();

    await step("Choices");
    choose("Str (15)", "+2");
    fireEvent.click(screen.getByLabelText("Longsword (Sap)"));
    await step("Summary");
    fireEvent.click(screen.getByRole("button", { name: "Reach level 4" }));
    await vi.waitFor(() => {
      expect(validateDocument("character", saved(server))).toMatchObject({ ok: true });
      const build = saved(server).build;
      expect(build.classes[0]).toMatchObject({ level: 4, weaponMasteries: ["srd-5.2:item:longsword"] });
      expect(build.classes[0]!.hitPointRolls).toBeUndefined(); // fixed Hit Points need no record
      expect(build.feats).toEqual([
        { key: "srd-5.2:feat:ability-score-improvement", source: "class", class: "srd-5.2:class:fighter", level: 4, abilityIncreases: { str: 2 } },
      ]);
    });
  }, 20_000);

  it("multiclasses into a new class, warning about the prerequisites", async () => {
    seed({ abilityScores: scores, classes: [{ key: "srd-5.2:class:fighter", level: 1 }] });
    renderApp(`/characters/${CHARACTER_ID}/level-up`);
    await screen.findByRole("heading", { name: "Level up Bryn" });
    choose("Class to gain a level in", "Wizard (new class, level 1)");
    expect(await screen.findByText("Multiclassing prerequisites not met")).toBeInTheDocument(); // Int 8

    // Dexterity 14 meets the Rogue's (and the Fighter's) prerequisite.
    choose("Class to gain a level in", "Rogue (new class, level 1)");
    expect(screen.queryByText("Multiclassing prerequisites not met")).not.toBeInTheDocument();
    expect(screen.getByText("Rogue level 1 features")).toBeInTheDocument();
    await step("Summary");
    for (const todo of ["choose skills for Expertise", "choose weapon masteries", "choose a skill proficiency"]) {
      expect(screen.getByText(todo)).toBeInTheDocument();
    }
  });
});

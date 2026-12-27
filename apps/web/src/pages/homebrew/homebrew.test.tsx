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

const MOONKIN = {
  kind: "dnd5e.species", schemaVersion: 1, key: "homebrew:species:moonkin", name: "Moonkin", creatureType: "Fey",
  size: { text: "Small or Medium", options: ["Small", "Medium"] }, speed: { text: "35 feet", feet: 35 },
  traits: [{ name: "Moonlit Hide", description: "Your Hit Point maximum increases by 1 per level." }],
  rules: {
    hitPointsPerLevel: 1,
    choices: [{ id: "phase", feature: "Lunar Phase", options: ["Waxing", "Waning"] }],
  },
  source: { pack: "homebrew" }, visibility: "dm", createdAt: TS, updatedAt: TS,
}; // prettier-ignore

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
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

describe("homebrew species", () => {
  it("creates a species with its own slug, then edits its traits and rules", async () => {
    const server = fakeServer();
    renderApp("/homebrew");
    fireEvent.click(await screen.findByRole("button", { name: "New species" }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Elf" } });
    fireEvent.click(screen.getByRole("button", { name: "Create species" }));

    // The SRD already has an "elf", so the homebrew one gets its own address.
    const path = "packs/homebrew/species/elf-homebrew.json";
    await vi.waitFor(() => expect(server.files.get(path)).toBeDefined());
    expect(server.files.get(path)?.data).toMatchObject({ key: "homebrew:species:elf-homebrew", name: "Elf", visibility: "dm" });

    // The editor opens on the new species.
    fireEvent.click(await screen.findByLabelText("Small"));
    fireEvent.change(screen.getByLabelText("Speed (feet)"), { target: { value: "35" } });
    fireEvent.click(screen.getByRole("button", { name: "Add a trait" }));
    fireEvent.change(screen.getByLabelText("Trait 1 name"), { target: { value: "Starsight" } });
    fireEvent.change(screen.getByLabelText("Trait 1 text"), { target: { value: "You see in dim light." } });
    fireEvent.click(screen.getByLabelText("Grants skill proficiencies of the player’s choice"));
    fireEvent.change(screen.getByLabelText("From the trait"), { target: { value: "Starsight" } });
    fireEvent.click(screen.getByLabelText("Perception"));
    fireEvent.click(screen.getByLabelText("Insight"));
    fireEvent.click(screen.getByRole("button", { name: "Add a choice" }));
    fireEvent.change(screen.getByLabelText("Choice 1 name"), { target: { value: "Star Lineage" } });
    fireEvent.change(screen.getByLabelText("Choice 1 options"), { target: { value: "North, South" } });
    fireEvent.change(screen.getByLabelText("Extra Hit Points per level"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await vi.waitFor(() => {
      const data = server.files.get(path)?.data;
      expect(data).toMatchObject({
        size: { text: "Small or Medium", options: ["Small", "Medium"] },
        speed: { text: "35 feet", feet: 35 },
        traits: [{ name: "Starsight", description: "You see in dim light." }],
        rules: {
          skills: { feature: "Starsight", count: 1, options: ["perception", "insight"] },
          choices: [{ id: "star-lineage", feature: "Star Lineage", options: ["North", "South"] }],
          hitPointsPerLevel: 1,
        },
      });
    });
    // Back on its page, with what it does in the rules.
    expect(await screen.findByText("Starsight: one skill proficiency from Perception, Insight.")).toBeInTheDocument();
    expect(screen.getByText("Star Lineage: one of North, South.")).toBeInTheDocument();
  }, 20_000);

  it("shows in the compendium, marked as homebrew", async () => {
    const server = fakeServer();
    server.put("packs/homebrew/species/moonkin.json", MOONKIN);
    renderApp("/compendium/species/moonkin");
    expect(await screen.findByRole("heading", { name: "Moonkin", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit in Homebrew" })).toBeInTheDocument();
    expect(screen.getByText(/^Moonlit Hide/)).toBeInTheDocument();
  });

  it("is listed with the SRD species", async () => {
    const server = fakeServer();
    server.put("packs/homebrew/species/moonkin.json", MOONKIN);
    renderApp("/compendium/species");
    expect(await screen.findByRole("link", { name: /Moonkin/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Dwarf/ })).toBeInTheDocument();
  });

  const seedCharacter = (species?: string) => {
    const server = fakeServer();
    server.put(`worlds/sunken-${WORLD_ID}/world.json`, {
      kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    server.put(`${CAMPAIGN_DIR}/campaign.json`, {
      kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
      system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    server.put("packs/homebrew/species/moonkin.json", MOONKIN);
    server.put(`${CAMPAIGN_DIR}/characters/${CHARACTER_ID}.json`, {
      kind: "character", schemaVersion: 1, id: CHARACTER_ID, campaignId: CAMPAIGN_ID, name: "Bryn",
      system: { id: "dnd5e", ruleset: "2024" }, visibility: "dm", createdAt: TS, updatedAt: TS,
      build: {
        abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
        classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }],
        ...(species ? { species: { key: species } } : {}),
      },
    }); // prettier-ignore
  };

  it("is offered in the builder, with its own choices", async () => {
    seedCharacter();
    renderApp(`/characters/${CHARACTER_ID}/build?step=origin`);
    const select = (await screen.findByLabelText("Species (race)")) as HTMLSelectElement;
    const option = [...select.options].find((o) => o.text === "Moonkin (Homebrew)");
    expect(option?.value).toBe("homebrew:species:moonkin");
    fireEvent.change(select, { target: { value: "homebrew:species:moonkin" } });
    // Its named choice comes from its rules.
    const phase = (await screen.findByLabelText("Lunar Phase")) as HTMLSelectElement;
    expect([...phase.options].map((o) => o.text)).toContain("Waning");
  }, 20_000);

  it("counts its rules on the sheet", async () => {
    seedCharacter("homebrew:species:moonkin");
    renderApp(`/characters/${CHARACTER_ID}`);
    // Wizard 1: 6 + Con 2 + Moonlit Hide 1.
    expect(await screen.findByText("9 /")).toBeInTheDocument();
    expect(screen.getByText("Moonlit Hide")).toBeInTheDocument();
  });
});

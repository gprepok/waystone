import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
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

const MAGIC = {
  "moonsilver-blade": {
    kind: "dnd5e.magic-item", schemaVersion: 1, key: "homebrew:magic-item:moonsilver-blade", name: "Moonsilver Blade",
    metaText: "Weapon (Longsword), Rare (Requires Attunement)", category: "Weapon", subtype: "Longsword", rarityText: "Rare",
    rarities: [{ rarity: "Rare" }], attunement: { required: true }, rules: { bonus: 2 },
    source: { pack: "homebrew" }, visibility: "dm", createdAt: TS, updatedAt: TS,
  },
  "moon-ward": {
    kind: "dnd5e.magic-item", schemaVersion: 1, key: "homebrew:magic-item:moon-ward", name: "Moon Ward",
    metaText: "Ring, Uncommon", category: "Ring", rarityText: "Uncommon", rarities: [{ rarity: "Uncommon" }],
    attunement: { required: false }, rules: { armorClass: 1 }, source: { pack: "homebrew" }, visibility: "dm", createdAt: TS, updatedAt: TS,
  },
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

/** Create an entry from the Homebrew page; its editor opens. */
async function create(button: string, name: string) {
  fireEvent.click(await screen.findByRole("button", { name: button }));
  change("Name", name);
  // Enabled once the existing entries are loaded (they keep the new one's address unique).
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

describe("homebrew spells, equipment and creatures", () => {
  it("writes a spell the way the SRD prints one", async () => {
    const server = fakeServer();
    renderApp("/homebrew");
    await create("New spell", "Moonbeam Lance");
    choose("Level", "Level 1");
    fireEvent.click(screen.getByLabelText("Wizard"));
    choose("Takes", "A Bonus Action");
    choose("Range", "A distance");
    change("Feet", "90");
    change("Material (M)", "a sliver of moonstone");
    choose("Lasts", "Minutes");
    fireEvent.click(screen.getByLabelText("Needs Concentration"));
    expect(screen.getByText("Reads: Bonus Action · 90 feet · V, S, M (a sliver of moonstone) · Concentration, up to 1 minute")).toBeInTheDocument();
    change("What it does", "A lance of silver light strikes one creature.");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const path = "packs/homebrew/spells/moonbeam-lance.json";
    await vi.waitFor(() =>
      expect(server.files.get(path)?.data).toMatchObject({
        key: "homebrew:spell:moonbeam-lance",
        level: 1,
        classes: ["Wizard"],
        castingTime: { text: "Bonus Action", unit: "bonus-action", ritual: false },
        range: { text: "90 feet", kind: "distance", feet: 90 },
        components: { text: "V, S, M (a sliver of moonstone)", verbal: true, somatic: true, material: "a sliver of moonstone" },
        duration: { text: "Concentration, up to 1 minute", concentration: true, unit: "minute", amount: 1, upTo: true },
        visibility: "dm",
      }),
    );
  }, 20_000);

  it("offers a homebrew spell to the classes that list it", async () => {
    const server = fakeServer();
    server.put("packs/homebrew/spells/moonbeam-lance.json", {
      kind: "dnd5e.spell", schemaVersion: 1, key: "homebrew:spell:moonbeam-lance", name: "Moonbeam Lance", level: 1, school: "Evocation",
      classes: ["Wizard"], castingTime: { text: "Action", ritual: false, unit: "action" }, range: { text: "90 feet", kind: "distance", feet: 90 },
      components: { text: "V, S", verbal: true, somatic: true, material: null }, duration: { text: "Instantaneous", concentration: false, unit: "instantaneous" },
      description: "A lance of silver light.", source: { pack: "homebrew" }, visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    seedCharacter(server, {
      abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
      classes: [{ key: "srd-5.2:class:wizard", level: 1, skills: ["arcana", "history"] }],
    });
    renderApp(`/characters/${CHARACTER_ID}/build?step=spells`);
    const book = await screen.findByRole("group", { name: "Spellbook" });
    expect(within(book).getByLabelText("Moonbeam Lance")).toBeInTheDocument();
  });

  it("makes a weapon from the editor", async () => {
    const server = fakeServer();
    renderApp("/homebrew");
    await create("New equipment", "Moonsteel Glaive");
    choose("Category", "Weapon");
    // The weapon's own fields appear once it is a weapon.
    await screen.findByLabelText("Damage dice");
    choose("Type", "Melee");
    change("Damage dice", "1d10");
    choose("Damage type", "Slashing");
    for (const p of ["Heavy", "Reach", "Two-Handed"]) fireEvent.click(screen.getByLabelText(p));
    choose("Mastery", "Graze");
    change("Cost", "40");
    change("Weight (lb.)", "6");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const path = "packs/homebrew/equipment/moonsteel-glaive.json";
    await vi.waitFor(() =>
      expect(server.files.get(path)?.data).toMatchObject({
        category: "weapon",
        cost: { text: "40 GP", cp: 4000 },
        weight: { text: "6 lb.", lb: 6 },
        weapon: {
          type: "Melee",
          damage: { text: "1d10 Slashing", dice: "1d10", type: "Slashing" },
          propertiesText: "Heavy, Reach, Two-Handed",
          properties: [{ name: "Heavy" }, { name: "Reach" }, { name: "Two-Handed" }],
          mastery: "Graze",
        },
      }),
    );
  }, 20_000);

  it("counts homebrew weapons and armor on the sheet", async () => {
    const server = fakeServer();
    server.put("packs/homebrew/equipment/moonsteel-glaive.json", {
      kind: "dnd5e.item", schemaVersion: 1, key: "homebrew:item:moonsteel-glaive", name: "Moonsteel Glaive", category: "weapon",
      cost: { text: "40 GP", cp: 4000 }, weight: { text: "6 lb.", lb: 6 },
      weapon: { category: "Martial", type: "Melee", damage: { text: "1d10 Slashing", dice: "1d10", type: "Slashing" }, propertiesText: "Heavy, Reach, Two-Handed",
        properties: [{ name: "Heavy" }, { name: "Reach" }, { name: "Two-Handed" }], mastery: "Graze" },
      source: { pack: "homebrew" }, visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    server.put("packs/homebrew/equipment/moonweave.json", {
      kind: "dnd5e.item", schemaVersion: 1, key: "homebrew:item:moonweave", name: "Moonweave", category: "armor",
      cost: { text: "60 GP", cp: 6000 }, weight: { text: "8 lb.", lb: 8 },
      armor: { category: "Medium", donDoff: "5 Minutes to Don and 1 Minute to Doff", armorClass: { text: "15 + Dex modifier (max 2)", base: 15, addDex: true, maxDex: 2 },
        strength: { text: "—" }, stealthDisadvantage: false },
      source: { pack: "homebrew" }, visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    seedCharacter(server, {
      abilityScores: { method: "manual", base: { str: 16, dex: 14, con: 14, int: 8, wis: 12, cha: 10 } },
      classes: [{ key: "srd-5.2:class:fighter", level: 1, skills: ["athletics", "perception"], weaponMasteries: ["homebrew:item:moonsteel-glaive"] }],
      equipment: [
        { item: "homebrew:item:moonsteel-glaive", quantity: 1, equipped: true },
        { item: "homebrew:item:moonweave", quantity: 1, equipped: true },
      ],
    });
    renderApp(`/characters/${CHARACTER_ID}`);
    const row = (await screen.findByText("Moonsteel Glaive", { selector: "td" })).closest("tr") as HTMLElement;
    expect(row).toHaveTextContent("+5"); // Str +3, proficiency +2
    expect(row).toHaveTextContent("1d10 + 3 Slashing");
    expect(row).toHaveTextContent("Graze");
    const ac = screen.getAllByText("AC", { selector: "span" })[0]?.nextElementSibling;
    expect(ac).toHaveTextContent("17 (+15 Moonweave, +2 Dex)"); // named, like SRD armor
  });

  it("builds a creature's stat block from its scores", async () => {
    const server = fakeServer();
    renderApp("/homebrew");
    await create("New creature", "Moonlit Stalker");
    change("Creature type", "Monstrosity");
    change("Alignment", "Chaotic Evil");
    fireEvent.click(screen.getByLabelText("Medium"));
    fireEvent.click(screen.getByLabelText("Large"));
    change("Armor Class", "14");
    change("Hit Dice", "4");
    choose("Die", "d10");
    change(/^Dex \(/, "16");
    change(/^Con \(/, "14");
    change(/^Wis \(/, "12");
    choose("Challenge rating", "CR 2 (450 XP)");
    fireEvent.click(screen.getByLabelText("Stealth"));
    fireEvent.click(screen.getByLabelText("Perception"));
    change("Darkvision (ft.)", "60");
    fireEvent.click(screen.getByRole("button", { name: "Add: Action" }));
    change("Action 1 name", "Moonclaw");
    change("Action 1 text", "*Melee Attack Roll:* +5, reach 10 ft. *Hit:* 8 (1d10 + 3) Slashing damage.");
    expect(screen.getByText("Hit Points: 30 (4d10 + 8) (Constitution added per die)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const path = "packs/homebrew/monsters/moonlit-stalker.json";
    await vi.waitFor(() =>
      expect(server.files.get(path)?.data).toMatchObject({
        meta: { text: "Large Monstrosity, Chaotic Evil", sizes: ["Large"], type: "Monstrosity", alignment: "Chaotic Evil" },
        armorClass: { text: "14", value: 14 },
        initiative: { text: "+3 (13)", bonus: 3, score: 13 },
        hitPoints: { text: "30 (4d10 + 8)", average: 30, dice: 4, die: 10, bonus: 8 }, // 4d10 averages 22
        abilities: { dex: { score: 16, mod: 3, save: 3 }, con: { score: 14, mod: 2, save: 2 } },
        skills: { text: "Perception +3, Stealth +5", entries: [{ name: "Perception", bonus: 3 }, { name: "Stealth", bonus: 5 }] },
        senses: { text: "Darkvision 60 ft.; Passive Perception 13", passivePerception: 13 },
        challenge: { text: "2 (XP 450; PB +2)", rating: "2", xp: 450, proficiencyBonus: 2 },
        actions: [{ name: "Moonclaw", description: "*Melee Attack Roll:* +5, reach 10 ft. *Hit:* 8 (1d10 + 3) Slashing damage." }],
      }),
    );
    // Back on its page, as a stat block.
    expect(await screen.findByText("30 (4d10 + 8)")).toBeInTheDocument();
    expect(screen.getByText("Darkvision 60 ft.; Passive Perception 13")).toBeInTheDocument();
  }, 30_000);
  it("makes a magic weapon with its bonus", async () => {
    const server = fakeServer();
    renderApp("/homebrew");
    await create("New magic item", "Moonsilver Blade");
    choose("Category", "Weapon");
    choose("Built on", "Longsword");
    choose("Rarity", "Rare");
    fireEvent.click(screen.getByLabelText("Requires attunement"));
    change("Only by", "a Paladin");
    change("Bonus to attack and damage rolls", "2");
    change("What it does", "You gain a +2 bonus to attack and damage rolls made with this magic weapon.");
    expect(screen.getByText("Weapon (Longsword), Rare (Requires Attunement by a Paladin)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const path = "packs/homebrew/magic-items/moonsilver-blade.json";
    await vi.waitFor(() =>
      expect(server.files.get(path)?.data).toMatchObject({
        key: "homebrew:magic-item:moonsilver-blade",
        category: "Weapon",
        subtype: "Longsword",
        metaText: "Weapon (Longsword), Rare (Requires Attunement by a Paladin)",
        rarityText: "Rare",
        rarities: [{ rarity: "Rare" }],
        attunement: { required: true, by: "a Paladin" },
        rules: { bonus: 2 },
        visibility: "dm",
      }),
    );
    expect(await screen.findByText("+2 to attack and damage rolls.")).toBeInTheDocument();
  }, 20_000);

  it("adds a homebrew magic item in the builder", async () => {
    const server = fakeServer();
    for (const [slug, doc] of Object.entries(MAGIC)) server.put(`packs/homebrew/magic-items/${slug}.json`, doc);
    seedCharacter(server, {
      abilityScores: { method: "manual", base: { str: 16, dex: 14, con: 14, int: 8, wis: 12, cha: 10 } },
      classes: [{ key: "srd-5.2:class:fighter", level: 1, skills: ["athletics", "perception"] }],
    });
    const path = `${CAMPAIGN_DIR}/characters/${CHARACTER_ID}.json`;
    renderApp(`/characters/${CHARACTER_ID}/build?step=equipment`);
    await screen.findByRole("heading", { name: "Equipment", level: 2 });
    choose("Add a magic item", "Moonsilver Blade (Homebrew)");
    fireEvent.click(screen.getAllByRole("button", { name: "Add" })[1] as HTMLElement);
    choose("What Moonsilver Blade is", "Longsword");
    fireEvent.click(await screen.findByLabelText("Attuned"));
    choose("Add a magic item", "Moon Ward (Homebrew)");
    fireEvent.click(screen.getAllByRole("button", { name: "Add" })[1] as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect((server.files.get(path)?.data.build as { equipment?: unknown[] }).equipment).toEqual([
        { item: "homebrew:magic-item:moonsilver-blade", quantity: 1, equipped: true, base: "srd-5.2:item:longsword", attuned: true },
        { item: "homebrew:magic-item:moon-ward", quantity: 1, equipped: true },
      ]),
    );
  }, 30_000);

  it("counts homebrew magic items on the sheet", async () => {
    const server = fakeServer();
    for (const [slug, doc] of Object.entries(MAGIC)) server.put(`packs/homebrew/magic-items/${slug}.json`, doc);
    seedCharacter(server, {
      abilityScores: { method: "manual", base: { str: 16, dex: 14, con: 14, int: 8, wis: 12, cha: 10 } },
      classes: [{ key: "srd-5.2:class:fighter", level: 1, skills: ["athletics", "perception"] }],
      equipment: [
        { item: "homebrew:magic-item:moonsilver-blade", quantity: 1, equipped: true, base: "srd-5.2:item:longsword", attuned: true },
        { item: "homebrew:magic-item:moon-ward", quantity: 1, equipped: true },
      ],
    });
    renderApp(`/characters/${CHARACTER_ID}`);
    // The blade's +2 and the ring's +1 AC.
    const row = (await screen.findByText(/^Moonsilver Blade/, { selector: "td" })).closest("tr") as HTMLElement;
    expect(row).toHaveTextContent("+7"); // Str 3, proficiency 2, blade 2
    expect(row).toHaveTextContent("1d8 + 5 Slashing");
    const ac = screen.getAllByText("AC", { selector: "span" })[0]?.nextElementSibling;
    expect(ac).toHaveTextContent("13 (+10 base, +2 Dex, +1 Moon Ward)");
  }, 30_000);
});

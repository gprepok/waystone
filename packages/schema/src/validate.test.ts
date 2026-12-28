import { describe, expect, it } from "vitest";
import {
  CURRENT_SCHEMA_VERSIONS,
  type CampaignDocument,
  isCoreKind,
  validateDocument,
  validateEvent,
} from "./index";

const ID = "01MAT744PTQMYV53X5KB9X7ASN";
const WORLD_ID = "01MAT744PTQMYV53X5KB9X7ASP";
const NOW = "2026-12-26T21:00:00Z";

const campaign: CampaignDocument = {
  kind: "campaign",
  schemaVersion: 1,
  id: ID,
  worldId: WORLD_ID,
  name: "The Sunken Crown",
  system: { id: "dnd5e", ruleset: "2024" },
  status: "planning",
  levelRange: { min: 1, max: 10 },
  themes: ["intrigue", "sea"],
  visibility: "players",
  createdAt: NOW,
  updatedAt: NOW,
};

describe("validateDocument", () => {
  it("accepts a valid campaign", () => {
    expect(validateDocument("campaign", campaign)).toEqual({ ok: true, value: campaign });
  });

  it("reports every problem with a JSON pointer", () => {
    const result = validateDocument("campaign", {
      ...campaign,
      id: "not-a-ulid",
      levelRange: { min: -1, max: 10 },
      typo: true,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const paths = result.issues.map((i) => i.path).sort();
    expect(paths).toEqual(["", "/id", "/levelRange/min"]);
    expect(result.issues.find((i) => i.path === "")?.message).toBe('unknown property "typo"');
  });

  it("rejects missing required fields and wrong constants", () => {
    const { name: _name, ...noName } = campaign;
    expect(validateDocument("campaign", noName).ok).toBe(false);
    expect(validateDocument("campaign", { ...campaign, schemaVersion: 2 }).ok).toBe(false);
    expect(validateDocument("campaign", { ...campaign, kind: "world" }).ok).toBe(false);
  });

  it("allows free-form namespaced extensions", () => {
    const withExt = { ...campaign, ext: { "my-plugin": { anything: [1, 2] } } };
    expect(validateDocument("campaign", withExt).ok).toBe(true);
    expect(validateDocument("campaign", { ...campaign, ext: { "Bad Key": 1 } }).ok).toBe(false);
  });

  it("validates the library.json the server writes", () => {
    const library = {
      kind: "library",
      schemaVersion: 1,
      app: "waystone",
      id: ID,
      name: "My Library",
      createdAt: NOW,
      formatVersion: 1,
      formatWrittenBy: { appVersion: "0.0.1", at: NOW },
    };
    expect(validateDocument("library", library).ok).toBe(true);
    const { formatVersion: _f, ...noFormat } = library;
    expect(validateDocument("library", noFormat).ok).toBe(false);
  });
});

describe("validateEvent", () => {
  it("accepts an event record like the server writes", () => {
    const event = {
      id: ID,
      ts: "2026-12-26T21:00:00.123Z",
      type: "dice.roll",
      schemaVersion: 1,
      data: { formula: "1d20+5", result: 17 },
    };
    expect(validateEvent(event).ok).toBe(true);
    expect(validateEvent({ ...event, ts: "yesterday" }).ok).toBe(false);
  });
});

describe("kinds", () => {
  it("exposes current schema versions", () => {
    expect(CURRENT_SCHEMA_VERSIONS).toEqual({ library: 1, world: 1, campaign: 1, player: 1, character: 1, npc: 1, location: 1, quest: 1, faction: 1, lore: 1, session: 1, encounter: 1, map: 1 });
  });

  it("recognises core kinds only", () => {
    expect(isCoreKind("world")).toBe(true);
    expect(isCoreKind("dnd5e.character")).toBe(false);
    expect(isCoreKind("toString")).toBe(false);
  });
});

describe("character documents", () => {
  const character = {
    kind: "character",
    schemaVersion: 1,
    id: "01ARYZ6S41041061050R3GG28D",
    campaignId: "01ARYZ6S41041061050R3GG28B",
    name: "Bryn",
    system: { id: "dnd5e", ruleset: "2024" },
    visibility: "dm",
    createdAt: "2026-12-27T10:00:00.000Z",
    updatedAt: "2026-12-27T10:00:00.000Z",
    build: {
      abilityScores: { method: "manual", base: { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 } },
      classes: [{ key: "srd-5.2:class:wizard", level: 1 }],
      equipment: [{ item: "srd-5.2:item:dagger", quantity: 2, equipped: true }, { name: "GP", quantity: 5 }],
    },
  };

  it("validates builds, including items by key or by name", () => {
    expect(validateDocument("character", character)).toMatchObject({ ok: true });
    const bad = { ...character, build: { ...character.build, equipment: [{ quantity: 1 }] } };
    expect(validateDocument("character", bad)).toMatchObject({ ok: false });
  });
});

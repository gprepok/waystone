import { validateDocument } from "@waystone/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StorageError, type StoredDocument, storage } from "../storage";
import { newId } from "./ids";
import { type StoredLocation, placeOptions } from "./locations";
import { applyChanges, diff, overlappingChanges, parseList } from "./merge";
import { CAMPAIGN_FILE, WORLD_FILE, campaignPath, slugify, worldPath } from "./paths";
import { saveChanges } from "./save";
import { createCampaign, createWorld } from "./worlds";

describe("newId", () => {
  it("encodes like the server's storage/ids.py", () => {
    // Same inputs through the server: _encode(1469918176385, bytes 1..10).
    expect(newId(1469918176385, Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]))).toBe(
      "01ARYZ6S41041061050R3GG28A",
    );
  });

  it("matches the schemas' ulid pattern and sorts by time", () => {
    const a = newId(1000);
    const b = newId(2000);
    expect(a).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(a < b).toBe(true);
  });
});

describe("paths", () => {
  it("makes readable, file-safe slugs", () => {
    expect(slugify("Faerûn: The Sword Coast!", "world")).toBe("faerun-the-sword-coast");
    expect(slugify("Ἀθῆναι", "world")).toBe("world");
    expect(slugify("a".repeat(60), "world")).toHaveLength(24);
    expect(slugify("The Very Long Name of the Sunken Realms", "world")).toBe("the-very-long-name-of-th");
  });

  it("puts campaigns inside their world's folder", () => {
    const world = worldPath("Sunken Realms", "01ARYZ6S41041061050R3GG28A");
    expect(world).toBe("worlds/sunken-realms-01ARYZ6S41041061050R3GG28A/world.json");
    expect(WORLD_FILE.test(world)).toBe(true);
    const campaign = campaignPath(world, "The Drowned Crown", "01ARYZ6S41041061050R3GG28B");
    expect(campaign).toBe(
      "worlds/sunken-realms-01ARYZ6S41041061050R3GG28A/campaigns/the-drowned-crown-01ARYZ6S41041061050R3GG28B/campaign.json",
    );
    expect(CAMPAIGN_FILE.test(campaign)).toBe(true);
    expect(WORLD_FILE.test(campaign)).toBe(false);
  });
});

const doc = {
  kind: "world",
  schemaVersion: 1,
  name: "Old",
  summary: "Short",
  futureField: { keep: true }, // written by a newer app version: must survive
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("merge", () => {
  it("lists only changed fields; emptied fields are removed", () => {
    expect(diff(doc, { name: "Old", summary: "" })).toEqual({ summary: undefined });
    expect(diff<Record<string, unknown>>(doc, { name: "New", tags: [] })).toEqual({ name: "New" });
  });

  it("keeps fields it doesn't know about", () => {
    const next = applyChanges(doc, { name: "New", summary: undefined }, "2026-02-02T00:00:00.000Z");
    expect(next).toEqual({
      kind: "world",
      schemaVersion: 1,
      name: "New",
      futureField: { keep: true },
      updatedAt: "2026-02-02T00:00:00.000Z",
    });
  });

  it("finds fields edited in two places", () => {
    const latest = { ...doc, name: "Theirs", summary: "Short" };
    expect(overlappingChanges(doc, latest, { name: "Mine" })).toEqual(["name"]);
    expect(overlappingChanges(doc, latest, { summary: "Mine" })).toEqual([]);
  });

  it("parses comma-separated lists", () => {
    expect(parseList(" coast, , undead,coast ")).toEqual(["coast", "undead"]);
  });
});

describe("saveChanges", () => {
  afterEach(() => vi.restoreAllMocks());
  const base: StoredDocument<typeof doc> = { path: "w.json", rev: "r1", data: doc, migrated: false, readOnly: false };
  const conflict = () => new StorageError("revision_conflict", "stale", 412, "r2");

  it("writes the changes against the revision it started from", async () => {
    const write = vi.spyOn(storage, "writeDocument").mockResolvedValue("r2");
    expect(await saveChanges(base, { name: "New" })).toEqual({ status: "saved", rev: "r2" });
    expect(write).toHaveBeenCalledWith("w.json", expect.objectContaining({ name: "New", futureField: { keep: true } }), "r1");
  });

  it("re-applies on top of a newer version when other fields changed", async () => {
    const latest = { ...base, rev: "r2", data: { ...doc, summary: "Theirs" } };
    const write = vi
      .spyOn(storage, "writeDocument")
      .mockRejectedValueOnce(conflict())
      .mockResolvedValueOnce("r3");
    vi.spyOn(storage, "readDocument").mockResolvedValue(latest);
    expect(await saveChanges(base, { name: "Mine" })).toEqual({ status: "saved", rev: "r3" });
    expect(write).toHaveBeenLastCalledWith(
      "w.json",
      expect.objectContaining({ name: "Mine", summary: "Theirs" }),
      "r2",
    );
  });

  it("reports a conflict instead of overwriting the same field", async () => {
    const latest = { ...base, rev: "r2", data: { ...doc, name: "Theirs" } };
    const write = vi.spyOn(storage, "writeDocument").mockRejectedValue(conflict());
    vi.spyOn(storage, "readDocument").mockResolvedValue(latest);
    expect(await saveChanges(base, { name: "Mine" })).toEqual({ status: "conflict", latest, fields: ["name"] });
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("reports a document deleted meanwhile", async () => {
    vi.spyOn(storage, "writeDocument").mockRejectedValue(conflict());
    vi.spyOn(storage, "readDocument").mockRejectedValue(new StorageError("not_found", "gone", 404));
    expect(await saveChanges(base, { name: "Mine" })).toEqual({ status: "deleted" });
  });
});

describe("created documents", () => {
  afterEach(() => vi.restoreAllMocks());

  it("are valid against the JSON Schemas, also after edits", async () => {
    vi.spyOn(storage, "writeDocument").mockResolvedValue("r1");
    const world = await createWorld({ name: "Sunken Realms", summary: "Drowned kingdoms." });
    expect(validateDocument("world", world.data)).toMatchObject({ ok: true });
    const campaign = await createCampaign(world, { name: "The Drowned Crown", status: "planning" });
    expect(validateDocument("campaign", campaign.data)).toMatchObject({ ok: true });
    const edited = applyChanges(campaign.data, { levelRange: { min: 1, max: 5 }, themes: ["sea"], startDate: "2027-01-09" });
    expect(validateDocument("campaign", edited)).toMatchObject({ ok: true });
  });
});

describe("places as choices", () => {
  const W = "01ARYZ6S41041061050R3GG28A";
  const place = (id: string, name: string, parentId?: string): StoredLocation =>
    ({ path: `worlds/w-${W}/entities/locations/${id}.json`, rev: "r", migrated: false, readOnly: false, data: { kind: "location", schemaVersion: 1, id, worldId: W, name, type: "other", ...(parentId ? { parentId } : {}), visibility: "dm", createdAt: "", updatedAt: "" } }) as StoredLocation;
  const places = [place("coast", "The Saltmarsh Coast"), place("town", "Gull's Rest", "coast"), place("inn", "The Drowned Anchor", "town"), place("isle", "Isle of Bones")];

  it("indents each place under the one it's in, after the whole world", () => {
    expect(placeOptions(places, "The whole world").map((o) => o.label)).toEqual([
      "The whole world",
      "The Saltmarsh Coast",
      " Gull's Rest",
      "  The Drowned Anchor",
      "Isle of Bones",
    ]);
  });

  it("leaves out a place with everything inside it", () => {
    expect(placeOptions(places, "The whole world", new Set(["town", "inn"])).map((o) => o.value)).toEqual(["", "coast", "isle"]);
    // Excluding the parent alone hides its children too: they'd be inside the place being moved.
    expect(placeOptions(places, "The whole world", new Set(["coast"])).map((o) => o.value)).toEqual(["", "isle"]);
  });
});

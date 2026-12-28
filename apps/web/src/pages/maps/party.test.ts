import { describe, expect, it } from "vitest";
import type { StoredLocation } from "../../data/locations";
import type { StoredWorldMap } from "../../data/maps";
import { partyOnMap } from "./party";

const W = "01ARYZ6S41041061050R3GG28A";
let n = 0;
const place = (id: string, parentId?: string): StoredLocation =>
  ({ path: `worlds/w-${W}/entities/locations/${id}.json`, rev: `r${++n}`, migrated: false, readOnly: false, data: { kind: "location", schemaVersion: 1, id, worldId: W, name: id, type: "other", ...(parentId ? { parentId } : {}), visibility: "dm", createdAt: "", updatedAt: "" } }) as StoredLocation;
const map = (id: string, fields: Record<string, unknown>): StoredWorldMap =>
  ({ path: `worlds/w-${W}/maps/${id}.json`, rev: `r${++n}`, migrated: false, readOnly: false, data: { kind: "map", schemaVersion: 1, id, worldId: W, name: id, visibility: "dm", createdAt: "", updatedAt: "", picture: { asset: "a", width: 1000, height: 600 }, ...fields } }) as StoredWorldMap;

// The coast › Gull's Rest › the Drowned Anchor › its cellar.
const places = [place("coast"), place("town", "coast"), place("inn", "town"), place("cellar", "inn"), place("cave", "coast")];
const coastMap = map("coast-map", { locationId: "coast", pins: [{ id: "p", x: 0.3, y: 0.4, visibility: "dm", link: { kind: "location", id: "cave" } }] });
const townMap = map("town-map", { locationId: "town", placement: { mapId: "coast-map", x: 0.6, y: 0.5, width: 0.1 }, pins: [{ id: "q", x: 0.7, y: 0.65, visibility: "dm", link: { kind: "location", id: "inn" } }] });
const all = [coastMap, townMap];

describe("the party on the map", () => {
  it("shows them at their place's pin on the map around it", () => {
    expect(partyOnMap(all, places, "inn")).toMatchObject({ map: { data: { id: "town-map" } }, at: { x: 0.7, y: 0.65 }, markedId: "inn" });
    expect(partyOnMap(all, places, "cave")).toMatchObject({ map: { data: { id: "coast-map" } }, at: { x: 0.3, y: 0.4 } });
  });

  it("shows them where the place they're in is, when theirs isn't marked", () => {
    // The cellar isn't on the town map, but the inn it's in is.
    expect(partyOnMap(all, places, "cellar")).toMatchObject({ map: { data: { id: "town-map" } }, markedId: "inn" });
  });

  it("finds a place by its own map placed on the map around it", () => {
    // In the town (its map placed on the coast's): the coast's map, at the town.
    expect(partyOnMap(all, places, "town")).toMatchObject({ map: { data: { id: "coast-map" } }, at: { x: 0.6, y: 0.5 }, markedId: "town" });
  });

  it("falls back to the place's own map, without a token", () => {
    expect(partyOnMap(all, places, "coast")).toEqual({ map: coastMap });
    expect(partyOnMap([], places, "inn")).toBeUndefined();
    expect(partyOnMap(all, places, undefined)).toBeUndefined();
  });
});

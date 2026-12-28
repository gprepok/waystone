import { describe, expect, it } from "vitest";
import type { StoredWorldMap } from "../../data/maps";
import { childGroups, deepestScale, fade, frameOf, groupRect, levelsAt, toChild, toParent } from "./atlas";

const W = "01ARYZ6S41041061050R3GG28A";
let n = 0;
const map = (id: string, fields: Record<string, unknown>): StoredWorldMap =>
  ({
    path: `worlds/w-${W}/maps/${id}.json`,
    rev: `r${++n}`,
    migrated: false,
    readOnly: false,
    data: { kind: "map", schemaVersion: 1, id, worldId: W, name: id, visibility: "dm", createdAt: "", updatedAt: "", ...fields },
  }) as StoredWorldMap;
const pic = (width: number, height: number) => ({ asset: `worlds/w-${W}/assets/A.png`, width, height });

// The coast (1000 × 620); the town (2000 × 1240) placed on it 110 px wide; the inn (600 × 372)
// placed on the town, 6 % of its width, with a cellar on the same spot.
const coast = map("coast", { locationId: "L-coast", picture: pic(1000, 620) });
const town = map("town", { locationId: "L-town", picture: pic(2000, 1240), placement: { mapId: "coast", x: 0.615, y: 0.55, width: 0.11 } });
const inn = map("inn", { locationId: "L-inn", order: 0, picture: pic(600, 372), placement: { mapId: "town", x: 0.67, y: 0.667, width: 0.06 } });
const cellar = map("cellar", { locationId: "L-inn", order: 1, picture: pic(600, 372) });
const elsewhere = map("other", { locationId: "L-far", picture: pic(500, 500), placement: { mapId: "nowhere", x: 0.5, y: 0.5, width: 0.1 } });
const all = [coast, town, inn, cellar, elsewhere];

describe("the atlas", () => {
  it("groups a place's maps in one frame, placed by the first", () => {
    const groups = childGroups(all, town);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.maps.map((m) => m.data.id)).toEqual(["inn", "cellar"]);
    expect(groups[0]!.shown.data.id).toBe("inn");
    expect(childGroups(all, town, { "L-inn": "cellar" })[0]!.shown.data.id).toBe("cellar");
    expect(childGroups(all, coast).map((g) => g.shown.data.id)).toEqual(["town"]);
  });

  it("turns points between a map and its frame, turned or not", () => {
    const f = frameOf({ mapId: "coast", x: 0.5, y: 0.5, width: 0.2, rotation: 90 }, { width: 1000, height: 620 }, { width: 400, height: 200 });
    expect(f).toMatchObject({ cx: 500, cy: 310, width: 200, height: 100, k: 0.5 });
    const corner = toParent(f, { x: 400, y: 0 }, { width: 400, height: 200 }); // top-right corner, turned a quarter
    expect(corner.x).toBeCloseTo(550);
    expect(corner.y).toBeCloseTo(410);
    const back = toChild(f, corner, { width: 400, height: 200 });
    expect(back.x).toBeCloseTo(400);
    expect(back.y).toBeCloseTo(0);
  });

  it("fades a placed map in as it fills the view", () => {
    expect(fade(200, 1000)).toBe(0);
    expect(fade(425, 1000)).toBeCloseTo(0.5);
    expect(fade(600, 1000)).toBe(1);
  });

  it("knows which map you're looking at", () => {
    const viewport = { width: 1000, height: 620 };
    // The whole coast: only the coast.
    expect(levelsAt(all, coast, { scale: 1, x: 0, y: 0 }, viewport).map((l) => l.map.data.id)).toEqual(["coast"]);
    // Zoomed in on the town until it fills the view: the town, at 0.11 screen px per town px × 10.
    const scale = 10;
    const view = { scale, x: 500 - 615 * scale, y: 310 - 341 * scale };
    const levels = levelsAt(all, coast, view, viewport);
    expect(levels.map((l) => l.map.data.id)).toEqual(["coast", "town"]);
    expect(levels[1]!.scale).toBeCloseTo(10 * (110 / 2000));
    // The town's centre in the coast's pixels.
    const centre = levels[1]!.toRoot({ x: 1000, y: 620 });
    expect(centre.x).toBeCloseTo(615);
    expect(centre.y).toBeCloseTo(341);
    // The inn's frame, to zoom to it from the town.
    const rect = groupRect(levels[1]!, childGroups(all, town)[0]!)!;
    expect(rect.width).toBeCloseTo(110 * 0.06);
    expect(rect.x).toBeCloseTo(560 + 0.67 * 110);
  });

  it("lets the viewer zoom deep enough for the smallest map", () => {
    // An inn pixel is (110 / 2000) × (120 / 600) coast pixels: zoom until it's 4 screen pixels.
    expect(deepestScale(all, coast)).toBeCloseTo(4 / ((110 / 2000) * (120 / 600)));
  });
});

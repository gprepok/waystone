import { validateDocument } from "@waystone/schema";
import type { MapDrawing } from "@waystone/schema";
import { describe, expect, it } from "vitest";
import { frameOfArea, frameOfView, subDrawing, subPlacement, subScale } from "./submap";

const world: MapDrawing = {
  width: 1000,
  height: 500,
  background: "parchment",
  grid: { kind: "squares", size: 10, label: "1 mile" },
  shapes: [
    { id: "r", type: "stroke", style: "road", points: [0, 250, 1000, 250], width: 4 },
    { id: "b", type: "building", x: 210, y: 110, w: 10, h: 20 },
    { id: "t", type: "stamp", stamp: "tower", x: 250, y: 150, size: 20 },
    { id: "a", type: "area", points: [800, 400, 900, 400, 900, 480] },
  ],
};

describe("a map of part of a map", () => {
  it("frames an area by the rectangle around it, and the view by what it shows", () => {
    expect(frameOfArea([0.2, 0.2, 0.5, 0.2, 0.4, 0.6])).toEqual({ x0: 0.2, y0: 0.2, x1: 0.5, y1: 0.6 });
    expect(frameOfArea([0.2, 0.2, 0.2, 0.2])).toBeNull(); // too small
    // Zoomed 2× on a 1000 × 500 surface in an 800 × 400 viewer, panned 200 px left and 100 up.
    expect(frameOfView({ scale: 2, x: -200, y: -100 }, { width: 800, height: 400 }, { width: 1000, height: 500 })).toEqual({ x0: 0.1, y0: 0.1, x1: 0.5, y1: 0.5 });
    // Zoomed out past the map: just the map.
    expect(frameOfView({ scale: 0.5, x: 100, y: 0 }, { width: 800, height: 400 }, { width: 1000, height: 500 })).toEqual({ x0: 0, y0: 0, x1: 1, y1: 1 });
  });

  it("copies the shapes inside, scaled up, and the grid with them", () => {
    const frame = { x0: 0.2, y0: 0.2, x1: 0.3, y1: 0.4 }; // 100 × 100 px from (200, 100)
    const d = subDrawing(world, frame);
    expect(d).toMatchObject({ width: 2000, height: 2000, background: "parchment", grid: { kind: "squares", size: 200, label: "1 mile" } });
    expect(d.shapes).toEqual([
      { id: "b", type: "building", x: 200, y: 200, w: 200, h: 400 },
      { id: "t", type: "stamp", stamp: "tower", x: 1000, y: 1000, size: 400 },
    ]); // the road runs below, the lake is far off
    expect(subDrawing(world, { x0: 0, y0: 0.4, x1: 1, y1: 0.6 }).shapes[0]).toEqual({ id: "r", type: "stroke", style: "road", points: [0, 100, 2000, 100], width: 8 });
    // Squares too big for the grid: no grid (the scale says how far things are instead).
    expect(subDrawing(world, { x0: 0.2, y0: 0.2, x1: 0.21, y1: 0.22 }).grid).toBeUndefined();
  });

  it("sits on its parent where the frame was, at its share of the scale", () => {
    const frame = { x0: 0.2, y0: 0.2, x1: 0.3, y1: 0.4 };
    expect(subPlacement("parent", frame)).toEqual({ mapId: "parent", x: 0.25, y: 0.3, width: 0.1 });
    expect(subScale({ unit: "mi", width: 100 }, frame)).toEqual({ unit: "mi", width: 10 });
    expect(subScale(undefined, frame)).toBeUndefined();
  });

  it("makes a drawing a map can hold", () => {
    const drawing = subDrawing(world, { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.95 });
    const map = { kind: "map", schemaVersion: 1, id: "01ARYZ6S41041061050R3GG28M", worldId: "01ARYZ6S41041061050R3GG28A", name: "Part", order: 0, visibility: "dm", createdAt: "2026-12-30T10:00:00.000Z", updatedAt: "2026-12-30T10:00:00.000Z", drawing }; // prettier-ignore
    expect(validateDocument("map", map)).toMatchObject({ ok: true });
  });
});

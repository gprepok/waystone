import type { MapShape } from "@waystone/schema";
import { describe, expect, it } from "vitest";
import { arcPoints, moveShape, nearestWall, roomOutline, rotateShape, shapeAt, shapeBounds, snapTo, unitOf, wallPath } from "./geometry";

const room: MapShape = { id: "r", type: "room", form: "rect", x: 100, y: 100, w: 200, h: 100, floor: "wood", wall: "thick" };
const tower: MapShape = { id: "t", type: "room", form: "round", x: 400, y: 100, w: 200, h: 200, floor: "flagstone", wall: "thick" };
const near = (a: number, b: number) => Math.abs(a - b) < 0.5;

describe("drawn shapes' geometry", () => {
  it("sizes walls by the grid, or by the drawing", () => {
    expect(unitOf({ width: 2000, grid: { kind: "squares", size: 100 } })).toBe(2);
    expect(unitOf({ width: 4000 })).toBe(2);
  });

  it("outlines square, round and shaped rooms", () => {
    expect(roomOutline(room)).toEqual([[100, 100], [300, 100], [300, 200], [100, 200]]);
    const round = roomOutline(tower);
    expect(round).toHaveLength(64);
    expect(round.every(([x, y]) => near(Math.hypot(x - 500, y - 200), 100))).toBe(true);
    expect(roomOutline({ ...tower, form: "octagon" })).toHaveLength(8);
    expect(roomOutline({ ...tower, form: "hexagon" })).toHaveLength(6);
  });

  it("bends a wall into an arc on the side its bulge says", () => {
    // A half circle over a 100-wide chord, above it (left of left-to-right).
    const arc = arcPoints([0, 0], [100, 0], 1, 8);
    expect(arc[0]).toEqual([0, 0]);
    expect(near(arc[8]![0], 100) && near(arc[8]![1], 0)).toBe(true);
    expect(near(arc[4]![0], 50) && near(arc[4]![1], -50)).toBe(true);
    expect(arcPoints([0, 0], [100, 0], -1, 8)[4]![1]).toBeGreaterThan(49);
    expect(wallPath({ points: [0, 0, 100, 0, 100, 100], bulges: [1] })).toBe("M 0 0 A 50.0 50.0 0 0 1 100 0 L 100 100");
  });

  it("finds the wall a door goes on, and which way it runs", () => {
    // On the room's top wall: along it.
    expect(nearestWall([room], 180, 106, 20)).toEqual({ x: 180, y: 100, angle: 0, width: 12 });
    // On its side: upright.
    expect(nearestWall([room], 296, 150, 20)).toMatchObject({ x: 300, y: 150, angle: 90 });
    // On the round tower's east side: upright too, along the curve.
    const east = nearestWall([tower], 598, 200, 20)!;
    expect(near(east.x, 600) && Math.abs(Math.abs(east.angle) - 90) < 6).toBe(true);
    expect(nearestWall([room], 180, 150, 20)).toBeNull();
  });

  it("picks the door before the room it's in, and moves, turns and snaps", () => {
    const door: MapShape = { id: "d", type: "opening", kind: "door", x: 200, y: 100, width: 40 };
    expect(shapeAt([room, door], 200, 102)?.id).toBe("d");
    expect(shapeAt([room, door], 150, 150)?.id).toBe("r");
    expect(shapeAt([room, door], 900, 900)).toBeUndefined();
    expect(moveShape(room, 10, -5)).toMatchObject({ x: 110, y: 95, w: 200, h: 100 });
    expect(rotateShape(door, 90)).toMatchObject({ rotation: 90 });
    expect(rotateShape({ ...door, rotation: 135 }, 90)).toMatchObject({ rotation: -135 });
    expect(rotateShape(room, 90)).toMatchObject({ x: 150, y: 50, w: 100, h: 200 });
    expect(snapTo(73, 50)).toBe(50);
    expect(shapeBounds(room, 1)).toEqual([94, 94, 306, 206]);
  });
});

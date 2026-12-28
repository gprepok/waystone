import { describe, expect, it } from "vitest";
import { niceLength, routeLength, scaleFrom, scaleFromGrid, toMiles, travelDays, travelHours } from "./measure";

const surface = { width: 1000, height: 500 };

describe("distances on a map", () => {
  it("sets a scale from a distance measured on the map", () => {
    // 200 px is 10 miles: the 1000 px map is 50 miles wide.
    expect(scaleFrom({ x: 0.1, y: 0.5 }, { x: 0.3, y: 0.5 }, surface, 10, "mi")).toEqual({ unit: "mi", width: 50 });
    expect(scaleFrom({ x: 0.1, y: 0.5 }, { x: 0.1, y: 0.5 }, surface, 10, "mi")).toBeUndefined();
  });

  it("takes a drawn map's scale from its grid", () => {
    const drawing = { width: 2000, height: 1250, background: "parchment" as const, shapes: [], grid: { kind: "squares" as const, size: 50, label: "5 ft" } };
    expect(scaleFromGrid(drawing)).toEqual({ unit: "ft", width: 200 });
    expect(scaleFromGrid({ ...drawing, grid: { ...drawing.grid, label: "2 miles" } })).toEqual({ unit: "mi", width: 80 });
    expect(scaleFromGrid({ ...drawing, grid: { ...drawing.grid, label: "a few steps" } })).toBeUndefined();
    expect(scaleFromGrid({ ...drawing, grid: { kind: "none", size: 50, label: "5 ft" } })).toBeUndefined();
  });

  it("measures a route along its points", () => {
    // 50 miles across: 0.1 of the width is 5 miles, then 0.2 of the height (100 px) another 5.
    const length = routeLength([0.1, 0.1, 0.2, 0.1, 0.2, 0.3], surface, { unit: "mi", width: 50 });
    expect(length).toBeCloseTo(10);
  });

  it("gives travel times at the 2024 paces", () => {
    expect(travelHours(6, "normal")).toBe(2);
    expect(travelHours(6, "fast")).toBe(1.5);
    expect(travelDays(48, "normal")).toBe(2);
    expect(travelDays(36, "slow")).toBe(2);
    expect(toMiles(5280, "ft")).toBe(1);
    expect(toMiles(16.09344, "km")).toBeCloseTo(10);
  });

  it("picks a round length for the scale bar", () => {
    expect(niceLength(7.3)).toBe(5);
    expect(niceLength(230)).toBe(200);
    expect(niceLength(0.13)).toBeCloseTo(0.1);
  });
});

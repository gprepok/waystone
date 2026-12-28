import { describe, expect, it } from "vitest";
import { advance, dayPart, timeOfDay } from "./clock";

describe("the in-game clock", () => {
  it("moves on across midnight into the next days", () => {
    expect(advance({ day: 1, minutes: 22 * 60 }, 3 * 60)).toEqual({ day: 2, minutes: 60 });
    expect(advance({ day: 3, minutes: 0, weather: "Fog" }, 2 * 24 * 60 + 5)).toEqual({ day: 5, minutes: 5, weather: "Fog" });
    expect(timeOfDay(21 * 60 + 5)).toBe("21:05");
  });

  it("knows the light by the time of day", () => {
    expect(dayPart(6 * 60)).toEqual({ part: "dawn", light: "dim" });
    expect(dayPart(12 * 60)).toEqual({ part: "day", light: "bright" });
    expect(dayPart(19 * 60 + 30)).toEqual({ part: "dusk", light: "dim" });
    expect(dayPart(23 * 60)).toEqual({ part: "night", light: "dark" });
  });
});

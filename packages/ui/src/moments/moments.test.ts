import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getEffectsLevel, playMoment, setEffectsLevel } from "./moments";

const canvases = () => document.querySelectorAll("canvas").length;
const washes = () => document.querySelectorAll(".ws-moment-wash").length;

function mockMotionPreference(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((q: string) => ({ matches: reduce && q.includes("reduce"), media: q })),
  );
}

beforeEach(() => {
  document.body.innerHTML = "";
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  // jsdom has no canvas implementation; give it a minimal 2D context.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    setTransform: vi.fn(),
    clearRect: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
});

afterEach(() => {
  setEffectsLevel(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("effects level", () => {
  it("defaults to full, or reduced when the OS prefers reduced motion", () => {
    mockMotionPreference(false);
    expect(getEffectsLevel()).toBe("full");
    mockMotionPreference(true);
    expect(getEffectsLevel()).toBe("reduced");
  });

  it("an explicit setting wins over the OS preference", () => {
    mockMotionPreference(true);
    setEffectsLevel("full");
    expect(getEffectsLevel()).toBe("full");
  });
});

describe("playMoment", () => {
  it("full: glows the origin, washes the screen and starts particles", () => {
    setEffectsLevel("full");
    const el = document.createElement("button");
    document.body.append(el);

    playMoment("critical", { origin: el });

    expect(el).toHaveClass("ws-moment-glow-ember");
    expect(washes()).toBe(1);
    expect(canvases()).toBe(1);
    expect(requestAnimationFrame).toHaveBeenCalled();
  });

  it("reduced: only a glow on the origin, no particles, washes or shaking", () => {
    setEffectsLevel("reduced");
    const el = document.createElement("button");
    document.body.append(el);

    playMoment("fumble", { origin: el });

    expect(el).toHaveClass("ws-moment-glow");
    expect(el).not.toHaveClass("ws-moment-shake");
    expect(washes()).toBe(0);
    expect(canvases()).toBe(0);
  });

  it("off: does nothing", () => {
    setEffectsLevel("off");
    const el = document.createElement("button");
    document.body.append(el);

    playMoment("levelUp", { origin: el });

    expect(el.className).toBe("");
    expect(document.body.children.length).toBe(1);
  });

  it("reuses one canvas for many moments", () => {
    setEffectsLevel("full");
    for (let i = 0; i < 5; i++) playMoment("triumph", { origin: { x: 10, y: 10 } });
    expect(canvases()).toBe(1);
  });

  it("never throws, even without a canvas implementation", () => {
    setEffectsLevel("full");
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    expect(() => playMoment("critical")).not.toThrow();
  });
});

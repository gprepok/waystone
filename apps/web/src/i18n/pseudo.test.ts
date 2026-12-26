import { describe, expect, it } from "vitest";
import { pseudoLocalize } from "./pseudo";

describe("pseudoLocalize", () => {
  it("accents letters, pads and brackets the text", () => {
    expect(pseudoLocalize("Language")).toBe("[Láñgüágé~~~]");
  });

  it("keeps interpolation placeholders intact", () => {
    expect(pseudoLocalize("v{{version}}")).toContain("{{version}}");
  });
});

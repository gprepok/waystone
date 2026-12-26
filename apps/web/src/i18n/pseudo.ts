import type { PostProcessorModule } from "i18next";

const ACCENTS: Record<string, string> = {
  a: "á", e: "é", i: "í", o: "ö", u: "ü", c: "ç", n: "ñ", y: "ý",
  A: "Å", E: "É", I: "Î", O: "Ø", U: "Ü", C: "Ç", N: "Ñ", Y: "Ý",
};

/** Accents and pads strings (~30% longer) to expose hard-coded text and layouts that can't grow. */
export function pseudoLocalize(text: string): string {
  // Keep {{interpolation}} placeholders intact so i18next can still fill them.
  const accented = text.replace(/\{\{[^}]+\}\}|./g, (m) => (m.length > 1 ? m : (ACCENTS[m] ?? m)));
  const padding = "~".repeat(Math.ceil(text.length * 0.3));
  return `[${accented}${padding}]`;
}

export const pseudoPostProcessor: PostProcessorModule = {
  type: "postProcessor",
  name: "pseudo",
  process: (value: string) => pseudoLocalize(value),
};

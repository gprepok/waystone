/**
 * Dice expressions and rolls (PLANNING.md Phase 3): "1d20 + 5", "2d6 + 1d4 - 1", "4d6kh3" (keep
 * the highest 3), "2d20kl1" (keep the lowest: Disadvantage), "d%" for d100. Rolls use the
 * browser's cryptographic random numbers, without the bias of `% sides`.
 */

export interface DiceTerm {
  type: "dice";
  sign: 1 | -1;
  count: number;
  sides: number;
  keep?: { which: "highest" | "lowest"; count: number };
}
export interface ConstantTerm {
  type: "constant";
  sign: 1 | -1;
  value: number;
}
export type Term = DiceTerm | ConstantTerm;

export interface RolledDie {
  sides: number;
  value: number;
  /** False for dice a "keep" dropped. */
  kept: boolean;
}

export interface Roll {
  /** The expression as normalised: "1d20 + 5". */
  expression: string;
  total: number;
  /** Every die, in term order. */
  dice: RolledDie[];
  /** The constants' sum. */
  modifier: number;
  /** A single kept d20 that came up 20 or 1. */
  natural?: 20 | 1;
}

export class DiceError extends Error {}

const MAX_DICE = 100;
const MAX_SIDES = 1000;
const TERM = /^(\d*)d(\d+|%)(?:(kh|kl|k)(\d+))?$/;

/** Parse an expression; throws `DiceError` with a readable message when it isn't one. */
export function parse(expression: string): Term[] {
  const text = expression.toLowerCase().replace(/\s+/g, "");
  if (!text) throw new DiceError("Enter dice to roll, like 1d20 + 5.");
  const parts = text.match(/[+-]?[^+-]+/g) ?? [];
  if (parts.join("") !== text) throw new DiceError(`“${expression}” isn’t a dice expression.`);
  const terms = parts.map((part): Term => {
    const sign = part.startsWith("-") ? -1 : 1;
    const body = part.replace(/^[+-]/, "");
    if (/^\d+$/.test(body)) return { type: "constant", sign, value: Number(body) };
    const m = TERM.exec(body);
    if (!m) throw new DiceError(`“${body}” isn’t a dice term (try 2d6 or 4d6kh3).`);
    const count = m[1] ? Number(m[1]) : 1;
    const sides = m[2] === "%" ? 100 : Number(m[2]);
    if (count < 1 || count > MAX_DICE) throw new DiceError(`Roll between 1 and ${MAX_DICE} dice at a time.`);
    if (sides < 2 || sides > MAX_SIDES) throw new DiceError(`Dice need between 2 and ${MAX_SIDES} sides.`);
    const term: DiceTerm = { type: "dice", sign, count, sides };
    if (m[3]) {
      const keep = Number(m[4]);
      if (keep < 1 || keep > count) throw new DiceError(`Keep between 1 and ${count} of ${count}d${sides}.`);
      term.keep = { which: m[3] === "kl" ? "lowest" : "highest", count: keep };
    }
    return term;
  });
  return terms;
}

/** "1d20 + 5", "2d20kh1 - 1". */
export function format(terms: Term[]): string {
  return terms
    .map((t, i) => {
      const body = t.type === "constant" ? String(t.value) : `${t.count}d${t.sides}${t.keep ? `${t.keep.which === "highest" ? "kh" : "kl"}${t.keep.count}` : ""}`;
      if (i === 0) return t.sign < 0 ? `-${body}` : body;
      return `${t.sign < 0 ? "-" : "+"} ${body}`;
    })
    .join(" ");
}

/** A whole number from 1 to `sides`, uniformly (rejection sampling avoids modulo bias). */
export function cryptoDie(sides: number): number {
  const range = 2 ** 32;
  const limit = range - (range % sides);
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    if (buffer[0]! < limit) return (buffer[0]! % sides) + 1;
  }
}

export function roll(expression: string, die: (sides: number) => number = cryptoDie): Roll {
  const terms = parse(expression);
  const dice: RolledDie[] = [];
  let total = 0;
  let modifier = 0;
  for (const t of terms) {
    if (t.type === "constant") {
      modifier += t.sign * t.value;
      total += t.sign * t.value;
      continue;
    }
    const values = Array.from({ length: t.count }, () => die(t.sides));
    // Which dice count: all, or the highest/lowest N (ties keep the earlier die).
    const order = values.map((v, i) => ({ v, i })).sort((a, b) => (t.keep?.which === "lowest" ? a.v - b.v : b.v - a.v) || a.i - b.i);
    const keptIndexes = new Set(order.slice(0, t.keep?.count ?? t.count).map((o) => o.i));
    values.forEach((value, i) => {
      const kept = keptIndexes.has(i);
      dice.push({ sides: t.sides, value, kept });
      if (kept) total += t.sign * value;
    });
  }
  const keptD20 = dice.filter((d) => d.kept && d.sides === 20);
  const naturalCandidates = terms.filter((t) => t.type === "dice" && t.sides === 20);
  const single = keptD20.length === 1 && naturalCandidates.length === 1;
  const natural = single && (keptD20[0]!.value === 20 || keptD20[0]!.value === 1) ? (keptD20[0]!.value as 20 | 1) : undefined;
  return { expression: format(terms), total, dice, modifier, ...(natural ? { natural } : {}) };
}

/** A d20 roll with a bonus, with Advantage or Disadvantage: "2d20kh1 + 5". */
export function d20(bonus: number, mode: "normal" | "advantage" | "disadvantage" = "normal"): string {
  const die = mode === "advantage" ? "2d20kh1" : mode === "disadvantage" ? "2d20kl1" : "1d20";
  return bonus ? `${die} ${bonus < 0 ? "-" : "+"} ${Math.abs(bonus)}` : die;
}

/** The dice part of a damage text ("1d8 + 3 Slashing" -> "1d8 + 3"), or undefined. */
export function damageDice(text: string): string | undefined {
  const m = /^\s*(\d+d\d+(?:\s*[+-]\s*\d+(?:d\d+)?)*)/.exec(text);
  return m?.[1]?.replace(/\s+/g, " ");
}

import type { BaseDocument } from "../storage";
import { nowTimestamp } from "./ids";

/**
 * Field edits made in a form: a value sets the field, `undefined` removes it (an emptied optional
 * field). Only fields the user actually changed are listed.
 */
export type Changes<T> = { [K in keyof T]?: T[K] | undefined };

const isEmpty = (v: unknown) =>
  v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

/**
 * Apply `changes` on top of `data`. Everything else in the document, including fields this app
 * version doesn't know, is kept as it is (PLANNING.md §6.5 rule 6: no silent field loss).
 */
export function applyChanges<T extends BaseDocument>(data: T, changes: Changes<T>, now = nowTimestamp()): T {
  const next: Record<string, unknown> = { ...data };
  for (const [key, value] of Object.entries(changes)) {
    if (isEmpty(value)) delete next[key];
    else next[key] = value;
  }
  next.updatedAt = now;
  return next as T;
}

/** Only the fields whose value differs from `original` (deep compare; empty values count as absent). */
export function diff<T extends object>(original: T, edited: Partial<T>): Changes<T> {
  const changes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(edited)) {
    const before = (original as Record<string, unknown>)[key];
    if (!sameValue(before, value)) changes[key] = isEmpty(value) ? undefined : value;
  }
  return changes as Changes<T>;
}

export function sameValue(a: unknown, b: unknown): boolean {
  if (isEmpty(a) && isEmpty(b)) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Changed fields that someone else also changed between `base` and `latest`. */
export function overlappingChanges<T extends object>(base: T, latest: T, changes: Changes<T>): string[] {
  return Object.keys(changes).filter(
    (key) => !sameValue((base as Record<string, unknown>)[key], (latest as Record<string, unknown>)[key]),
  );
}

/** "a, b , c" -> ["a", "b", "c"] (trimmed, no empties, no duplicates). */
export function parseList(text: string): string[] {
  return [...new Set(text.split(",").map((s) => s.trim()).filter(Boolean))];
}

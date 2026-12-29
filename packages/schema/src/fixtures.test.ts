import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { CURRENT_SCHEMA_VERSIONS, isCoreKind, validateDocument, validateEvent } from "./index";

/**
 * The newest release's migration fixtures (PLANNING.md §6.5, issue #3) pass this package's
 * validators too, so the UI and the server agree on what a valid document is. (Older releases'
 * fixtures are migrated and checked by the server: apps/server/tests/test_fixtures.py.)
 */
const FIXTURES = join(__dirname, "..", "fixtures");
const byVersion = (a: string, b: string) => {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
};
const newest = readdirSync(FIXTURES).filter((d) => statSync(join(FIXTURES, d)).isDirectory()).sort(byVersion).at(-1)!;
const library = join(FIXTURES, newest, "library");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}
const all = walk(library).map((full) => relative(library, full).replaceAll("\\", "/"));
// Documents, not the trash's bookkeeping or deleted copies.
const documents = all.filter((rel) => rel.endsWith(".json") && !rel.startsWith(".trash/"));

describe(`migration fixtures ${newest}`, () => {
  it("has documents and event logs", () => {
    expect(documents.length).toBeGreaterThan(20);
    expect(all.some((rel) => rel.endsWith(".jsonl"))).toBe(true);
  });

  it.each(documents)("%s validates", (rel) => {
    const doc = JSON.parse(readFileSync(join(library, rel), "utf8")) as { kind: string; schemaVersion: number };
    // Homebrew kinds (dnd5e.*) are content-pack entries, validated by the server's schema set.
    if (!isCoreKind(doc.kind)) return;
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSIONS[doc.kind]);
    const result = validateDocument(doc.kind, doc);
    expect(result.ok ? [] : result.issues).toEqual([]);
  });

  it("validates every logged event", () => {
    const lines = all.filter((rel) => rel.endsWith(".jsonl")).flatMap((rel) => readFileSync(join(library, rel), "utf8").split("\n").filter(Boolean));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      const result = validateEvent(JSON.parse(line));
      expect(result.ok ? [] : result.issues).toEqual([]);
    }
  });
});

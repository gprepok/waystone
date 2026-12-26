// Generate TypeScript types from the JSON Schemas in ../schemas (the single source of truth).
// Usage: node scripts/generate.mjs [--check]   (--check fails if generated files are stale; used in CI)

import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "json-schema-to-typescript";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const schemasDir = join(root, "schemas");
const outDir = join(root, "src", "generated");
const check = process.argv.includes("--check");

const banner = `/* Generated from packages/schema/schemas — do not edit.
 * Run \`pnpm --filter @waystone/schema generate\` after changing a schema. */`;

const files = (await readdir(schemasDir)).filter((f) => f.endsWith(".schema.json")).sort();
let stale = [];

for (const file of files) {
  const schema = JSON.parse(await readFile(join(schemasDir, file), "utf8"));
  const isCommon = file === "common.schema.json";
  // Strip $id so $refs resolve against files on disk instead of the (fake) URL.
  const { $id: _id, ...local } = schema;
  let ts = await compile(local, schema.title, {
    cwd: schemasDir,
    bannerComment: banner,
    additionalProperties: false,
    unreachableDefinitions: isCommon, // common only has $defs; emit them all
    strictIndexSignatures: true,
    style: { semi: true, singleQuote: false, printWidth: 100 },
  });
  if (isCommon) {
    // The empty top-level "Common" type (and its doc comment) is meaningless; keep only the $defs.
    ts = ts.replace(
      /(?:\/\*\*(?:(?!\*\/)[\s\S])*\*\/\n)?export (?:type Common = unknown;|interface Common \{[^}]*\})\n/,
      "",
    );
  }
  const outFile = join(outDir, file.replace(".schema.json", ".ts"));
  const current = await readFile(outFile, "utf8").catch(() => null);
  if (current === ts) continue;
  if (check) stale.push(outFile);
  else await writeFile(outFile, ts);
}

if (stale.length) {
  console.error(`Generated types are out of date:\n  ${stale.join("\n  ")}`);
  console.error("Run: pnpm --filter @waystone/schema generate");
  process.exit(1);
}
console.log(check ? "Generated types are up to date." : `Generated ${files.length} files.`);

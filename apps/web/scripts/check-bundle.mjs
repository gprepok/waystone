// Check the performance budget for the initial JavaScript (PLANNING.md §8.2, issue #10): the entry
// chunk and everything it imports statically, gzipped, must stay under BUDGET_KB. Lazy-loaded
// pages don't count; they load when first opened. Run after `vite build` (CI does).
// Usage: node scripts/check-bundle.mjs

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const BUDGET_KB = Number(process.env.BUNDLE_BUDGET_KB ?? 300); // the variable is for trying the check out
const dist = join(dirname(dirname(fileURLToPath(import.meta.url))), "dist");

let manifest;
try {
  manifest = JSON.parse(readFileSync(join(dist, ".vite", "manifest.json"), "utf8"));
} catch {
  console.error("No build manifest: run `vite build` first.");
  process.exit(2);
}

const entry = Object.values(manifest).find((chunk) => chunk.isEntry);
const seen = new Set();
const visit = (chunk) => {
  if (seen.has(chunk.file)) return;
  seen.add(chunk.file);
  for (const key of chunk.imports ?? []) visit(manifest[key]);
};
visit(entry);

let total = 0;
for (const file of seen) {
  const kb = gzipSync(readFileSync(join(dist, file)), { level: 9 }).length / 1024;
  total += kb;
  console.log(`${kb.toFixed(1).padStart(8)} KB  ${file}`);
}
const verdict = total <= BUDGET_KB ? "within" : "OVER";
console.log(`${total.toFixed(1).padStart(8)} KB  initial JavaScript, gzipped (${verdict} the ${BUDGET_KB} KB budget)`);
process.exit(total <= BUDGET_KB ? 0 : 1);

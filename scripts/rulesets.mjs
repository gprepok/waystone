#!/usr/bin/env node
// The repository's rulesets (.github/rulesets/*.json) against what GitHub has (SECURITY.md).
//
//   node scripts/rulesets.mjs           compare: what's missing or different (changes nothing)
//   node scripts/rulesets.mjs --apply   create the missing ones and update the different ones
//
// Needs the GitHub CLI, signed in as a repository admin. GitHub only enforces (and only shows)
// rulesets on public repositories, or with GitHub Pro.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, ".github", "rulesets");
const apply = process.argv.includes("--apply");

const gh = (...args) => JSON.parse(execFileSync("gh", ["api", ...args], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }) || "null");
const repo = execFileSync("gh", ["repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"], { encoding: "utf8" }).trim();

let existing;
try {
  existing = gh(`repos/${repo}/rulesets`);
} catch (err) {
  console.error(`✗ GitHub won't show ${repo}'s rulesets: ${String(err.stderr ?? err).trim().split("\n")[0]}`);
  console.error("  (rulesets need a public repository or GitHub Pro)");
  process.exit(1);
}

/** A value with its objects' keys in order, so the order GitHub lists them in doesn't matter. */
const sorted = (v) =>
  Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;

/** What matters in a ruleset, comparable as text. */
const shape = (r) =>
  JSON.stringify(sorted({
    target: r.target,
    enforcement: r.enforcement,
    include: [...(r.conditions?.ref_name?.include ?? [])].sort(),
    rules: (r.rules ?? []).map((x) => ({ type: x.type, parameters: x.parameters ?? null })).sort((a, b) => a.type.localeCompare(b.type)),
    bypass: (r.bypass_actors ?? []).map((b) => `${b.actor_type}:${b.actor_id}:${b.bypass_mode}`).sort(),
  }));

let differences = 0;
for (const file of readdirSync(DIR).filter((f) => f.endsWith(".json"))) {
  const wanted = JSON.parse(readFileSync(join(DIR, file), "utf8"));
  const found = existing.find((r) => r.name === wanted.name);
  if (!found) {
    differences++;
    console.log(`✗ missing: "${wanted.name}" (${file})`);
    if (apply) gh("-X", "POST", `repos/${repo}/rulesets`, "--input", join(DIR, file)) && console.log("  created");
    continue;
  }
  const full = gh(`repos/${repo}/rulesets/${found.id}`);
  if (shape(full) === shape(wanted)) {
    console.log(`✓ "${wanted.name}" is as in ${file}`);
    continue;
  }
  differences++;
  const have = JSON.parse(shape(full));
  const want = JSON.parse(shape(wanted));
  console.log(`✗ "${wanted.name}" differs from ${file}:`);
  for (const key of Object.keys(want)) {
    if (JSON.stringify(have[key]) !== JSON.stringify(want[key])) {
      console.log(`  ${key}:\n    GitHub: ${JSON.stringify(have[key])}\n    file:   ${JSON.stringify(want[key])}`);
    }
  }
  if (apply) gh("-X", "PUT", `repos/${repo}/rulesets/${found.id}`, "--input", join(DIR, file)) && console.log("  updated");
}
const named = readdirSync(DIR).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(DIR, f), "utf8")).name);
for (const r of existing.filter((r) => !named.includes(r.name))) {
  console.log(`• also on GitHub, not in .github/rulesets: "${r.name}"`);
}
if (differences && !apply) console.log("\nRun with --apply to make GitHub match the files.");

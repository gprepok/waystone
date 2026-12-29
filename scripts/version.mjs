#!/usr/bin/env node
// Waystone's one version (docs/RELEASING.md). The source is apps/server/pyproject.toml; the web
// app, the packages and the bundle's fallback carry the same number, and the installer reads it.
//
//   node scripts/version.mjs check [--tag vX.Y.Z]   all agree (and, for a tag, it's that release)
//   node scripts/version.mjs prepare X.Y.Z          set it everywhere, date the CHANGELOG section
//   node scripts/version.mjs notes X.Y.Z            print that release's CHANGELOG section
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PYPROJECT = "apps/server/pyproject.toml";
const FALLBACK = "apps/server/src/waystone_server/__init__.py";
const CHANGELOG = "CHANGELOG.md";
const PACKAGES = ["apps/web/package.json", ...readdirSync(join(ROOT, "packages")).map((p) => `packages/${p}/package.json`)];
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const write = (rel, text) => writeFileSync(join(ROOT, rel), text);
const fail = (message) => {
  console.error(`✗ ${message}`);
  process.exit(1);
};

const PY_VERSION = /^(version\s*=\s*")([^"]+)(")/m;
const FALLBACK_VERSION = /(__version__ = ")([^"]+)(")/;
const pyVersion = () => PY_VERSION.exec(read(PYPROJECT))?.[2] ?? fail(`${PYPROJECT} has no version`);

/** Every place the version is written, and what it says there. */
function versions() {
  return [
    [PYPROJECT, pyVersion()],
    [FALLBACK, FALLBACK_VERSION.exec(read(FALLBACK))?.[2]],
    ...PACKAGES.map((rel) => [rel, JSON.parse(read(rel)).version]),
  ];
}

/** The CHANGELOG section for `heading` ("Unreleased" or a version), without its heading line. */
function section(heading) {
  const text = read(CHANGELOG);
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const start = text.search(new RegExp(`^## \\[${escaped}\\]`, "m"));
  if (start < 0) return null;
  const rest = text.slice(start);
  const next = rest.slice(1).search(/^## \[/m);
  return { line: rest.slice(0, rest.indexOf("\n")), body: (next < 0 ? rest : rest.slice(0, next + 1)).slice(rest.indexOf("\n") + 1).trim() };
}

function check(tag) {
  const version = pyVersion();
  if (!SEMVER.test(version)) fail(`${version} isn't a version (MAJOR.MINOR.PATCH)`);
  const wrong = versions().filter(([, v]) => v !== version);
  if (wrong.length) fail(`not ${version}: ${wrong.map(([rel, v]) => `${rel} (${v ?? "none"})`).join(", ")}. Run: pnpm release:prepare ${version}`);
  if (tag !== undefined) {
    if (tag !== `v${version}`) fail(`the tag ${tag} isn't this version (v${version})`);
    const released = section(version);
    if (!released || !/^## \[[^\]]+\] - \d{4}-\d{2}-\d{2}$/.test(released.line)) fail(`${CHANGELOG} has no dated section for ${version}`);
    if (!released.body) fail(`${CHANGELOG}'s section for ${version} is empty`);
  } else if (!section("Unreleased") && !section(version)) {
    fail(`${CHANGELOG} needs an "## [Unreleased]" section`);
  }
  console.log(`✓ Waystone ${version} everywhere (${versions().length} places)`);
}

function prepare(version) {
  if (!SEMVER.test(version ?? "")) fail("usage: pnpm release:prepare X.Y.Z");
  write(PYPROJECT, read(PYPROJECT).replace(PY_VERSION, `$1${version}$3`));
  write(FALLBACK, read(FALLBACK).replace(FALLBACK_VERSION, `$1${version}$3`));
  for (const rel of PACKAGES) write(rel, read(rel).replace(/("version":\s*")[^"]+(")/, `$1${version}$2`));
  // The lock records the project's own version too (CI installs with --locked).
  const uv = process.platform === "win32" ? ["py", ["-m", "uv", "lock"]] : ["uv", ["lock"]];
  execFileSync(uv[0], [...uv[1], "--project", "apps/server"], { cwd: ROOT, stdio: "inherit" });

  // Unreleased becomes this release, dated today, with a fresh Unreleased above it.
  const text = read(CHANGELOG);
  if (section(version)) {
    console.log(`${CHANGELOG} already has ${version}; left as it is`);
  } else {
    const unreleased = section("Unreleased");
    if (!unreleased?.body) fail(`${CHANGELOG}: nothing under "## [Unreleased]" to release`);
    const today = new Date().toISOString().slice(0, 10);
    write(CHANGELOG, text.replace(/^## \[Unreleased\][ \t]*$/m, `## [Unreleased]\n\n## [${version}] - ${today}`));
  }
  check();
  console.log(`Next: pnpm fixtures:add <demo library>, then follow docs/RELEASING.md`);
}

function notes(version) {
  const released = section(version ?? "");
  if (!released) fail(`${CHANGELOG} has no section for ${version}`);
  console.log(released.body);
}

const [command, arg, value] = process.argv.slice(2);
if (command === "check") check(arg === "--tag" ? value : undefined);
else if (command === "prepare") prepare(arg);
else if (command === "notes") notes(arg);
else fail("usage: version.mjs check [--tag vX.Y.Z] | prepare X.Y.Z | notes X.Y.Z");

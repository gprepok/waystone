# Migration fixtures

One folder per Waystone release, each holding a library in that release's format
(PLANNING.md §6.5 "How it's enforced"). They prove every later version can still open what an
earlier one wrote.

## What CI checks, for every release's set

`apps/server/tests/test_fixtures.py`:

- every document opens, migrates to the current format and validates; migrating again changes
  nothing; data in `ext` that no Waystone knows comes through untouched;
- event logs still read;
- opening the library writes nothing. An older format opens read-only, and **Back up and upgrade**
  keeps a snapshot identical to the library as it was, then leaves every document current. The
  current format opens editable, and a save changes only the document saved;
- a released set is frozen: its files must match `MANIFEST.sha256`;
- the current app version has a set.

`packages/schema/src/fixtures.test.ts`: the newest set also passes the UI's validators.

## Adding a release's set

When releasing a new version (the release checklist, issue #4):

```sh
pnpm fixtures:add "<path to the demo library>"
```

It copies the library (without its `.waystone/` cache) to `<version>/library/`, adds unknown data
to `ext` in one document of each kind, and writes `MANIFEST.sha256`. Use a library with every kind
of document; the tests check the set covers them.

Never edit a released set. If a format changes, the old set stays as it is, and the new release
adds its own.

## Long paths on Windows

A fixture set keeps a real library's folder names, so its paths are long (up to about 190
characters from the repository root). Clone the repository into a short folder, or let git use
long paths: `git config --global core.longpaths true`.

# Releasing Waystone

Every release follows this checklist. Nothing ships that fails a step: data safety across versions
(PLANNING.md §6.5) is a release blocker.

## Versions

One version for the whole app, `MAJOR.MINOR.PATCH` ([Semantic Versioning](https://semver.org)).
Its source is `apps/server/pyproject.toml`. `pnpm release:prepare` writes the same number to the
web app, the packages, the bundle's fallback and the uv lock, and the installer reads it from
there. CI (`pnpm version:check`) fails if any of them disagree.

Until 1.0:

- **MINOR** (0.**2**.0): new features, and **any change to the library format**: a schema
  version bump, a new kind of document, or files that move.
- **PATCH** (0.2.**1**): fixes that change no file format.

From 1.0, a format change that older Waystones can't open is a **MAJOR** release.

## Commits

[Conventional Commits](https://www.conventionalcommits.org): `type(scope): summary`, where type is
`feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci` or `chore`, and scope is optional
(`feat(maps): …`). A change to a file format says so in its body (`Format: …`), so it isn't missed
in the CHANGELOG or this checklist.

## Checklist

1. **Main is green**: the last CI run on `main` passed. CI builds macOS and Linux only weekly; run it
   on every OS first (Actions › CI › Run workflow, on `main`) and check that passes too.
2. **CHANGELOG**: everything a user would notice since the last release is under
   `## [Unreleased]` in `CHANGELOG.md`, in their words (what they can now do, what's fixed), not
   the commits'.
3. **Did a file format change?** Any document's `schemaVersion`, a new kind, a moved file or folder.
   If so, all of these:
   - [ ] the schema's version is bumped, with a migration from the old version (ADR 0003), and the
     generated types are updated (`pnpm --filter @waystone/schema generate`);
   - [ ] `LIBRARY_FORMAT_VERSION` is bumped (`apps/server/src/waystone_server/storage/library.py`),
     and folder moves have an `UPGRADE_STEPS` entry (`storage/snapshots.py`);
   - [ ] the upgrade tests pass (`apps/server/tests/test_fixtures.py`): every past release's
     fixtures open, migrate and upgrade from a snapshot;
   - [ ] the CHANGELOG says libraries are upgraded (backed up first) when opened, and older
     versions of Waystone can't open them after that;
   - [ ] the version is a MINOR (or MAJOR) bump.
4. **Set the version**: `pnpm release:prepare X.Y.Z`. It sets the version everywhere, updates the
   uv lock and turns `## [Unreleased]` into `## [X.Y.Z] - <today>`.
5. **Add this release's fixtures**: bring the demo library up to date (every kind of document, in
   this release's format), then `pnpm fixtures:add "<path to the demo library>"`. Fixtures of past
   releases are never edited (`packages/schema/fixtures/README.md`).
6. **Check it all**: `pnpm typecheck`, `pnpm test`, `pnpm version:check`, and the server's tests and
   lint (`uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .` in `apps/server`).
7. **Commit and tag**: `chore(release): vX.Y.Z`, then `git tag vX.Y.Z` and
   `git push origin main vX.Y.Z`.
8. **The release workflow** (`.github/workflows/release.yml`) checks the tag matches the version and
   the CHANGELOG, builds the Windows installer and the macOS and Linux bundles, and creates a
   **draft** GitHub release with this version's CHANGELOG section as its notes.
9. **Try the installer** before publishing the draft, on Windows:
   - [ ] a fresh install starts, creates a library and opens it again after a restart;
   - [ ] installing over the previous release keeps settings, recent libraries and backups (they
     live in the user's folders, never the install folder), and its libraries open;
   - [ ] if the format changed: a library from the previous release shows **Back up and upgrade**,
     the backup is listed in Settings, and restoring it brings back the old library;
   - [ ] uninstalling leaves libraries, settings and backups where they are.
10. **Publish the draft release** on GitHub. Until code signing (issue #5) is in place, its notes
    say the installer is unsigned and Windows SmartScreen will warn about it.

## Where things live

| What | Where |
|---|---|
| The version | `apps/server/pyproject.toml` (copied by `pnpm release:prepare`) |
| What changed | `CHANGELOG.md` |
| Each release's fixtures | `packages/schema/fixtures/<version>/` |
| Library format | `LIBRARY_FORMAT_VERSION` in `storage/library.py` |
| Release builds | `.github/workflows/release.yml` (on a `v*` tag) |

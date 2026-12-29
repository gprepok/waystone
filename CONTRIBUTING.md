# Contributing to Waystone

Thanks for wanting to help. Waystone is a free, local-first world and campaign manager for
D&D 5e (2024 rules, SRD 5.2.1). Bug reports, ideas, translations, fixes and features are all
welcome. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

The big picture (what Waystone is for, how it's built, what comes next) is in
[docs/PLANNING.md](docs/PLANNING.md); the reasons behind major choices are in
[docs/adr/](docs/adr/).

## Reporting a bug or asking for something

Open an issue. For a bug, say what you did, what you expected and what happened instead, plus
your Waystone version (the app's status shows it: “Local server online · v…”) and operating
system.
**Never attach your library**: it holds your campaign, and possibly your players' names. If a
document seems to cause the problem, copy it, replace the text in it, and attach that.

**Security problems** (anything that could let another program or website reach your library):
please don't open a public issue. Report it privately through the repository's **Security** tab
(“Report a vulnerability”).

## Setting up

You need [Node.js](https://nodejs.org/) 24 (22 or later works) with [pnpm](https://pnpm.io/) 10,
and [Python](https://www.python.org/) 3.14 (3.12 or later works) with [uv](https://docs.astral.sh/uv/).

```sh
git clone https://github.com/gprepok/waystone.git
cd waystone
pnpm install
uv sync --project apps/server
```

On Windows, clone into a short folder (the migration fixtures have long paths), or first run
`git config --global core.longpaths true`.

Run it in two terminals:

```sh
pnpm dev:server   # the local server on http://127.0.0.1:47800
pnpm dev:web      # the app on http://localhost:5173
```

Create a library somewhere you don't mind experimenting in. Never point a development build at a
library you care about: it may hold changes that aren't released yet.

## Before you send a change

Run what CI runs:

```sh
pnpm version:check
pnpm --filter @waystone/schema check   # the generated types match the schemas
pnpm typecheck
pnpm test
pnpm build && pnpm --filter @waystone/web check:bundle   # stays within the size budget

cd apps/server
uv run ruff check . && uv run ruff format --check .
uv run pytest
```

Changes to the SRD content pipeline also need `uv run srd-pipeline build --check` in
`tools/srd-pipeline`.

## How the code is laid out

| Folder | What's there |
|---|---|
| `apps/web` | The app: React and TypeScript (Vite, Tailwind, i18next) |
| `apps/server` | The local server (Python, FastAPI): every file the app reads or writes goes through it |
| `packages/schema` | JSON Schemas of every kind of document, generated TypeScript types, validators, and each release's migration fixtures |
| `packages/system-dnd5e-2024` | The rules engine: everything on a character sheet is worked out from the choices stored |
| `packages/ui` | The design system ("Arcane Night") |
| `content/srd-5.2` | The SRD 5.2.1 content pack, built by `tools/srd-pipeline` |
| `locales` | The app's text, per language |
| `packaging` | The executable and Windows installer |

## Things to keep in mind

- **People's data comes first.** Libraries are their campaigns, often years of them. Read the
  data safety rules (PLANNING.md §6.5) before changing anything that reads or writes files: saves
  are atomic and name the revision they replace, nothing is deleted without going to the trash,
  fields Waystone doesn't recognise are kept, and opening a library never writes to it.
- **A new field or kind of document** means changing its schema in `packages/schema/schemas`, then
  running `pnpm --filter @waystone/schema generate`. A new kind is also registered in
  `packages/schema/src/validate.ts` and the server's schema tests. Every field must say whether
  players see it in the player view (`_FIELDS` in `apps/server/src/waystone_server/storage/publish.py`;
  a test fails until it does). Changing an existing format needs a schema version bump and a
  migration ([docs/RELEASING.md](docs/RELEASING.md), step 3).
- **Rules content comes only from the official SRD 5.2.1** (CC BY 4.0), never from books, other
  sites or memory: `tools/srd-pipeline` builds it from the official PDF, checked by its hash.
- **All text the app shows** goes in `locales/en/common.json`, never in the code, so it can be
  translated.
- **Accessibility**: everything works with a keyboard, controls have names a screen reader can
  read, and tests find things by role and name the same way.
- **Tests** come with each change: the web app's next to its code (`*.test.tsx`), the server's
  in `apps/server/tests`.

## Commits and pull requests

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org):
`type(scope): summary`, with type `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`
or `chore` (for example `fix(maps): keep pins in place when the picture is replaced`). If a change
alters a file format, say so in the body (`Format: …`).

Open a pull request against `main` with a short description of what changes for someone using
Waystone, and how you checked it. Keep each pull request to one change; CI must pass before it's
merged. Anything a user would notice also goes under `## [Unreleased]` in
[CHANGELOG.md](CHANGELOG.md).

## Licence

Waystone is licensed under the [GNU Affero General Public License v3.0](LICENSE). By contributing,
you agree that your contribution is licensed under it too.

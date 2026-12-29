# Waystone

**A local-first world and campaign manager for D&D 5e (and, later, other tabletop RPGs).**

Your worlds, kept on your own device: no account, no subscription, no server. Everything is stored as plain JSON files in a folder you choose — local disk or a synced folder such as OneDrive.

> **Status:** working towards the first release: worlds and campaigns, the SRD 5.2.1 compendium, characters, homebrew, running sessions, encounters and combat, maps, and a player view all work. See [CHANGELOG.md](CHANGELOG.md) for what's in it, and [docs/PLANNING.md](docs/PLANNING.md) for the vision, architecture and roadmap.

## User guide

- [Maps: how much you can put on one](docs/guide/maps.md): how big a map can get, what slows it down, and how to keep busy maps quick.

## Development

### Prerequisites
- [Node.js](https://nodejs.org/) 22+ (CI uses 24) and [pnpm](https://pnpm.io/) 10 (`npm i -g pnpm`)
- [Python](https://www.python.org/) 3.12+ (CI uses 3.14) and [uv](https://docs.astral.sh/uv/)

How to contribute, and everything CI checks: [CONTRIBUTING.md](CONTRIBUTING.md). Releases: [docs/RELEASING.md](docs/RELEASING.md).

### Setup
```sh
pnpm install
uv sync --project apps/server
```

### Run in development
Two terminals:
```sh
pnpm dev:server   # Python API on http://127.0.0.1:47800
pnpm dev:web      # Vite dev server on http://localhost:5173 (proxies /api to the Python server)
```

### Test
```sh
pnpm typecheck && pnpm test        # web
cd apps/server && uv run pytest    # server
```

### Rebuild the SRD content pack
```sh
cd tools/srd-pipeline
uv run srd-pipeline build   # downloads the official PDF (hash-checked), writes content/srd-5.2/
```
Review `content/srd-5.2/REVIEW.md` after every rebuild. CI runs `srd-pipeline build --check`.

### Build the executable
```sh
pnpm package              # single-file executable -> packaging/out/Waystone(.exe)
pnpm package:installer    # Windows installer       -> packaging/out/Waystone-<version>-setup.exe
```
The single-file executable opens the app in your default browser; close its console window to quit. The installer needs [Inno Setup 6](https://jrsoftware.org/isinfo.php). It installs per user (no admin rights), and the installed app runs from a tray icon ("Open Waystone" / "Quit Waystone"). Installing, upgrading and uninstalling only touch the program folder, never your libraries or settings.

## Repository layout
```
apps/web        React + TypeScript UI (Vite, Tailwind, i18next)
apps/server     Python local server (FastAPI) + launcher
packages/       Shared TS packages: schema (+ migration fixtures), system-dnd5e-2024 (rules engine), ui
content/        Rules content packs (SRD 5.2.1: spells, classes, subclasses, species, backgrounds, feats, equipment, monsters, magic items, rules glossary, gameplay toolbox, rules chapters), built by tools/srd-pipeline
locales/        UI translations
packaging/      Executable/installer build scripts
tools/          Build-time tools (srd-pipeline: official SRD PDF → content pack)
docs/           Planning document and architecture decision records
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

Waystone is licensed under the [GNU Affero General Public License v3.0](LICENSE).

Rules content (in `content/srd-5.2/`) is used under the SRD's license:

> This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

Waystone is compatible with fifth edition.

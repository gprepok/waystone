# ADR 0001 — React SPA served by a thin local Python server, packaged with PyInstaller

- **Status:** Accepted
- **Date:** 2026-12-26

## Context
Waystone must be offline, store data as files on the user's disk (including synced folders like OneDrive), run on Windows, macOS and Linux, and install from a single executable/installer. The UI is React. Python is acceptable for backend work.

## Decision
- The UI is a React single-page app. Rules logic and calculations run in the browser (TypeScript) for instant feedback.
- A thin Python (FastAPI + Uvicorn) server owns file-system access and serves the built UI.
- The launcher binds to `127.0.0.1` only, on a free port, and opens the default browser.
- PyInstaller bundles server + built UI into one executable per OS (no cross-compilation; CI builds each OS).
- The frontend talks to storage only through an API/adapter layer, so the server can later be wrapped (Tauri/Electron sidecar) or swapped.

## Consequences
- Spike results (Windows, 2026-12-26): one-file `Waystone.exe` is ~16 MB; launch → first API response ≈ 1.8 s, most of it one-file self-extraction. Installers should ship PyInstaller's one-dir layout to get well under the 2 s budget.
- The app runs in a browser tab; closing the tab does not stop the server. The installed (windowed) app therefore shows a tray icon with "Open Waystone" / "Quit Waystone", and logs to the user log folder.
- One instance per user: the running app records its URL in `instance.json` in the config folder, and a second launch just opens the browser at it. It also holds a named mutex so the installer can ask to close it before an upgrade.
- Installer results (Windows, 2026-12-27): Inno Setup, one-dir layout, ~20 MB download, ~50 MB installed; launch → first API response ≈ 1.2 s.
- Unsigned PyInstaller executables can trigger SmartScreen/antivirus warnings; code signing is required before public release.

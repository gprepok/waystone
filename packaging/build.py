"""Build a single-file Waystone executable for the current OS.

Run from the repo root:  pnpm package
(equivalent to: uv run --project apps/server --group packaging python packaging/build.py)

Steps: build the web UI -> bundle it with the Python server via PyInstaller -> packaging/out/.
PyInstaller cannot cross-compile, so each OS builds its own executable (see CI).
"""

import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB_DIST = ROOT / "apps" / "web" / "dist"
SCHEMAS = ROOT / "packages" / "schema" / "schemas"
OUT = ROOT / "packaging" / "out"
WORK = OUT / "work"


def run(cmd: list[str]) -> None:
    print("$", " ".join(cmd), flush=True)
    # shell=True on Windows so `pnpm` resolves to pnpm.cmd.
    subprocess.run(cmd, cwd=ROOT, check=True, shell=os.name == "nt")


def main() -> None:
    if "--skip-web" not in sys.argv:
        run(["pnpm", "--filter", "@waystone/web", "build"])
    if not (WEB_DIST / "index.html").is_file():
        sys.exit(f"Web UI not built: {WEB_DIST / 'index.html'} is missing")

    shutil.rmtree(WORK, ignore_errors=True)
    run(
        [
            sys.executable,
            "-m",
            "PyInstaller",
            "--noconfirm",
            "--clean",
            "--onefile",
            "--name",
            "Waystone",
            "--distpath",
            str(OUT),
            "--workpath",
            str(WORK),
            "--specpath",
            str(WORK),
            "--add-data",
            f"{WEB_DIST}{os.pathsep}web",
            "--add-data",
            f"{SCHEMAS}{os.pathsep}schemas",
            # Dist metadata lets importlib.metadata report the real version inside the bundle.
            "--copy-metadata",
            "waystone",
            str(ROOT / "packaging" / "entry.py"),
        ]
    )
    exe = OUT / ("Waystone.exe" if os.name == "nt" else "Waystone")
    print(f"\nBuilt {exe} ({exe.stat().st_size / 1_048_576:.1f} MB)")


if __name__ == "__main__":
    main()

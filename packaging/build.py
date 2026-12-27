"""Build Waystone for the current OS.

Run from the repo root:
    pnpm package               single-file executable  -> packaging/out/Waystone(.exe)
    pnpm package:installer     Windows installer       -> packaging/out/Waystone-<version>-setup.exe

Steps: build the web UI -> bundle it with the Python server via PyInstaller -> (installer) wrap the
one-folder build with Inno Setup. PyInstaller cannot cross-compile, so each OS builds its own.
"""

import os
import shutil
import subprocess
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB_DIST = ROOT / "apps" / "web" / "dist"
SCHEMAS = ROOT / "packages" / "schema" / "schemas"
CONTENT = ROOT / "content"
OUT = ROOT / "packaging" / "out"
WORK = OUT / "work"
ISS = ROOT / "packaging" / "windows" / "waystone.iss"


def run(cmd: list[str]) -> None:
    print("$", " ".join(cmd), flush=True)
    # shell=True on Windows so `pnpm` resolves to pnpm.cmd.
    subprocess.run(cmd, cwd=ROOT, check=True, shell=os.name == "nt")


def version() -> str:
    pyproject = tomllib.loads(
        (ROOT / "apps" / "server" / "pyproject.toml").read_text("utf-8")
    )
    return pyproject["project"]["version"]


def find_iscc() -> str:
    """Inno Setup's compiler: on PATH, in a per-user install, or in Program Files (CI)."""
    candidates = [
        shutil.which("iscc"),
        os.path.expandvars(r"%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"),
        os.path.expandvars(r"%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"),
        os.path.expandvars(r"%ProgramFiles%\Inno Setup 6\ISCC.exe"),
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return candidate
    sys.exit(
        "Inno Setup 6 (ISCC.exe) not found; install it from https://jrsoftware.org/isinfo.php"
    )


def content_data() -> list[str]:
    args = []
    for pack in sorted(CONTENT.glob("*/pack.json")):
        name = pack.parent.name
        args += ["--add-data", f"{pack.parent / '*.json'}{os.pathsep}content/{name}"]
    return args


def pyinstaller(onedir: bool, icon: Path) -> None:
    shutil.rmtree(WORK, ignore_errors=True)
    mode = ["--onedir", "--windowed"] if onedir else ["--onefile"]
    run(
        [
            sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean", *mode,
            "--name", "Waystone",
            "--distpath", str(OUT / "app" if onedir else OUT),
            "--workpath", str(WORK),
            "--specpath", str(WORK),
            "--icon", str(icon),
            "--add-data", f"{WEB_DIST}{os.pathsep}web",
            "--add-data", f"{SCHEMAS}{os.pathsep}schemas",
            # Content packs: only the entry files, never the downloaded source PDF.
            *content_data(),
            # pystray picks its backend at runtime; make sure the Windows one is bundled.
            "--hidden-import", "pystray._win32",
            # Dist metadata lets importlib.metadata report the real version inside the bundle.
            "--copy-metadata", "waystone",
            str(ROOT / "packaging" / "entry.py"),
        ]
    )  # fmt: skip


def main() -> None:
    installer = "--installer" in sys.argv
    if installer and os.name != "nt":
        sys.exit("The installer is built on Windows (Inno Setup).")
    if "--skip-web" not in sys.argv:
        run(["pnpm", "--filter", "@waystone/web", "build"])
    if not (WEB_DIST / "index.html").is_file():
        sys.exit(f"Web UI not built: {WEB_DIST / 'index.html'} is missing")

    from waystone_server.icon import write_ico

    icon = write_ico(OUT / "waystone.ico")
    pyinstaller(onedir=installer, icon=icon)

    if not installer:
        exe = OUT / ("Waystone.exe" if os.name == "nt" else "Waystone")
        print(f"\nBuilt {exe} ({exe.stat().st_size / 1_048_576:.1f} MB)")
        return

    v = version()
    run(
        [
            find_iscc(), "/Q",
            f"/DAppVersion={v}",
            f"/DSourceDir={OUT / 'app' / 'Waystone'}",
            f"/DIconFile={icon}",
            f"/DLicenseFile={ROOT / 'LICENSE'}",
            f"/O{OUT}",
            str(ISS),
        ]
    )  # fmt: skip
    setup = OUT / f"Waystone-{v}-setup.exe"
    print(f"\nBuilt {setup} ({setup.stat().st_size / 1_048_576:.1f} MB)")


if __name__ == "__main__":
    main()

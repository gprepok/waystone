import argparse
import sys

from .build import REPO, write_or_check


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="srd-pipeline", description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    build = sub.add_parser("build", help="build a content pack from its official source PDF")
    build.add_argument("--pack", default="srd-5.2", help="pack folder under content/")
    build.add_argument(
        "--check", action="store_true", help="fail if the committed pack differs (for CI)"
    )
    args = parser.parse_args(argv)
    sys.exit(write_or_check(REPO / "content" / args.pack, check=args.check))


if __name__ == "__main__":
    main()

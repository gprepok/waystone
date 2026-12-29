# Security

Waystone keeps people's campaigns on their own computer. A security problem is anything that could
let someone else read, change or delete them, or run code on the computer through Waystone.

## Reporting a problem

Please **don't open a public issue**. Report it privately: the repository's **Security** tab →
**Report a vulnerability**. Say what you found, how to reproduce it, and what it could let someone
do. You'll get a reply within a week; once it's fixed, the release notes credit you unless you'd
rather they didn't.

## Supported versions

Fixes go into the latest release. Waystone checks every older library format still opens
(PLANNING.md §6.5), so updating is always the way to get a fix.

## How Waystone is built to be safe

- **The local server answers only this computer.** It listens on `127.0.0.1`, refuses requests
  addressed to any other name (DNS rebinding), and accepts changes only from Waystone's own pages
  (`apps/server/src/waystone_server/app.py`).
- **Files stay inside the library.** Every path the app is given is checked, so nothing can read or
  write outside the library folder; restoring a backup refuses entries that would land outside it.
- **No text becomes code.** The app never turns text from a library (yours, or a shared one) into
  HTML, and pictures are checked by their contents (PNG, JPEG or WebP only).
- **Players see only what's shared.** The player view publishes only the fields each kind of
  document shares (`storage/publish.py`; a test fails for a field nobody classified).

## The repository and its builds

- GitHub Actions run with a read-only token; only the release job may write, and only to create a
  draft release. Pull requests from forks get no secrets and no write access.
- Every action is pinned to a commit, not a tag that could be moved; Dependabot keeps the pins and
  dependencies up to date.
- No dependency may run install scripts unless listed in `pnpm-workspace.yaml`, and versions
  published less than a day ago aren't installed.
- Releases are built by CI from a `v*` tag, never on someone's computer, and published by hand
  after the installer is tried (`docs/RELEASING.md`). The Windows installer isn't code-signed yet
  (issue #5).

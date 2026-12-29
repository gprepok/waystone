# Repository rulesets

What protects `main` and the release tags (SECURITY.md). GitHub enforces rulesets on public
repositories (or with GitHub Pro); on a private free repository they are saved but not enforced.

- **main.json**: `main` can't be deleted or force-pushed; changes arrive by pull request with CI
  passing (lint, typecheck and tests; the SRD pack; the Windows build) and every review thread
  resolved. Repository admins (the maintainer) may bypass, so a solo maintainer can still push.
- **release-tags.json**: only admins create `v*` tags, and nobody moves or deletes one, so a
  release tag always names the code that was built.

Apply them (or compare with what's set) with `node scripts/rulesets.mjs`.

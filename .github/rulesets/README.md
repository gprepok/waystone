# Repository rulesets

What protects `main` and the release tags (SECURITY.md). GitHub enforces rulesets on public
repositories (or with GitHub Pro); on a private free repository they are saved but not enforced.

- **main.json** ("main protection"): `main` can't be deleted or force-pushed; changes arrive by
  pull request, squash-merged, with one approving review (a new push needs a fresh one), every
  review thread resolved, and CI passing (lint, typecheck and tests; the SRD pack; the Windows
  build). The maintainer (@gprepok) may bypass, so a solo maintainer can still push and merge.
- **release-tags.json** ("main tag ruleset"): only the maintainer creates `v*` tags, and nobody
  moves or deletes one, so a release tag always names the code that was built.

Apply them (or compare with what's set) with `node scripts/rulesets.mjs`.

## When the repository goes public

GitHub offers these only on public repositories, so they are switched on then:

1. Check the rulesets match these files (and fix them if not):
   `node scripts/rulesets.mjs`, then `node scripts/rulesets.mjs --apply` if anything differs.
2. Pull requests from first-time and outside contributors need approval before CI runs them:
   `gh api -X PUT repos/gprepok/waystone/actions/permissions/fork-pr-contributor-approval -f approval_policy=all_external_contributors`
3. Secret scanning, with push protection (a pushed token is refused):
   `gh api -X PATCH repos/gprepok/waystone -F "security_and_analysis[secret_scanning][status]=enabled" -F "security_and_analysis[secret_scanning_push_protection][status]=enabled"`
4. Private vulnerability reporting (SECURITY.md sends people there):
   `gh api -X PUT repos/gprepok/waystone/private-vulnerability-reporting`
5. Code scanning: Settings › Code security › CodeQL analysis › Set up › Default.

Already on while private: Actions limited to GitHub's own, verified creators' and the two named
actions, each pinned to a commit (`sha_pinning_required`); a read-only Actions token; Dependabot
alerts and security fixes.

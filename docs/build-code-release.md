# Build, code & release

**This is the master reference for how a change gets from a pull request to a release.** It covers commit conventions, versioning, tests, skip markers, releasing, the one-time repository settings, and recovery from the failure modes a release train can fall into.

Related docs: [`CLAUDE.md`](../CLAUDE.md) for architecture and commands, [`docs/adrs/`](adrs/) for the decisions behind all of it.

## The whole flow

Every push to `main` runs the tests and release-please. release-please works out whether a version should be cut. A release is a tag, a GitHub Release, a move of the floating major tag and an npm publish. The one deployment is the project site: `site-pages.yml` publishes `site/` to GitHub Pages on pushes to `main` that touch it or the root `package.json`, so a release redeploys it.

```mermaid
flowchart TD
    A["Open a PR<br/>Conventional Commit title"] --> C["Squash-merge to main<br/>title becomes the commit"]
    C --> D{"Is the title a<br/>bumping type?"}
    D -->|"chore · docs · refactor<br/>style · test · ci · build"| E["No version change"]
    D -->|"feat · fix · perf<br/>revert · !"| F["release-please opens or<br/>updates the release PR"]
    F --> G["You merge the release PR"]
    G --> H["release-please cuts the<br/>vX.Y.Z tag + GitHub Release"]
    H --> I["move-major-tag points<br/>the major tag at the release"]
    H --> J["publish-npm publishes the CLI<br/>with provenance"]
```

## 1. Code

Conventional Commits.

- Title is at most 50 characters, with no Gitmoji and no emoji: `build: add conventions and toolchain`
- Body as bullets: short statements, lowercase first character, lines at most 72 characters
- Footer trailers link work items: `closes #123` (task), `fixes #123` (bug), `related #123` (contributes to)

The **title decides the version**, because merges are squashed and release-please reads the squash commit. The repo allows squash merges only, takes the squash title from the PR title, deletes the branch on merge, and gives workflows a read-only default token. A refactor that changes observable behavior must be titled `fix:` or `feat:`. Titled `refactor:`, it ships silently unversioned.

## 2. Versioning

The action is one release unit: component `agentic-rollcall`, root `.`, tags `vX.Y.Z` with no component prefix, because `uses:` lines and the Marketplace expect that form. release-please runs in manifest mode, so there is one standing release PR. The manifest starts at `0.0.0`, and `initial-version` makes the first release `0.1.0` instead of release-please's default `1.0.0`.

| Commit type | Bump |
| --- | --- |
| `feat` | minor |
| `fix`, `perf`, `revert` | patch |
| `!` suffix or `BREAKING CHANGE:` footer | major (minor before 1.0, through `bump-minor-pre-major`) |
| `chore`, `docs`, `refactor`, `style`, `test`, `ci`, `build` | **none** |

A commit set containing only non-bumping types produces **no release at all**, not a patch. v1.0.0 is cut deliberately (section 5), never by a breaking change landing before launch.

**What counts toward the release** is decided by path, then filtered by commit type. `exclude-paths` in `release-please-config.json` removes whole directories from the release. The commit type decides the bump, and `exclude-paths` only subtracts: a path being listed is not what causes a bump, and a `docs:` change under a listed path still bumps nothing.

Exclusion is **directory-prefix only**. release-please matches `<path>/`, never file equality, so a root-level file like `README.md` cannot be path-excluded. What keeps a docs-only edit to it from cutting a release is the commit type.

## 3. Tests

Tests gate pull requests. Every PR and every push to `main` runs:

| Workflow | Job (required check) | What it runs |
| --- | --- | --- |
| `test-package.yml` | `package-tests` | `typecheck`, `build`, the committed bundles' freshness and `test:coverage` at 100% |
| `test-scripts.yml` | `Run scripts/ unit tests` | `typecheck:scripts` and `test:scripts`: the repo guards and tooling tests |
| `test-scripts.yml` | `Lint workflows with actionlint` | actionlint over `.github/workflows`, from a pinned, checksum-verified release |
| `test-scripts.yml` | `Audit workflows with zizmor` | zizmor at medium severity and above |
| `test-scripts.yml` | `Verify workflow lockfile` | `gh actions-lock --verify` |

`test-site.yml` type-checks, tests and builds the project site in `site/`, then runs its linux visual snapshots. It is path-filtered, so it is not a required check ([`site.md`](site.md#ci-deploy-and-scans)). `site-pages.yml` runs the unit gate again and deploys the site, and scans it with Rollcall's own scanner after a push. `site-scan-monthly.yml` scans the live site once a month in both modes.

`package-tests` is the roll-up of the test jobs in `test-package.yml`, so the required check keeps one name.

## 4. Skip markers

| Marker | Skips | Where it's valid |
| --- | --- | --- |
| `[skip ci]` | everything | Hand-written commits. **Never** on a release PR or commit: it would skip release-please's own release job, so no tag and no GitHub Release. |

`[skip ci]` is the only skip marker.

**A release PR title carries no bracket group:** `chore: release${component} ${version}`, which renders as `chore: release 0.1.0` because the tag carries no component. release-please re-parses its own generated title on merge to recover the version to tag, and the parser shipped in every published action (v4 to v5) escapes only the *first* `[` and `]`. A second group compiles as a regex character class and the anchored pattern can never match. `scripts/release-title-pattern.test.mts` round-trips the configured pattern through the shipped parser as a regression guard.

## 5. Releasing

When release-please creates a release, `move-major-tag` in `release-please.yml` points `v<major>` at the release commit, so `uses: andrewconnell/agentic-rollcall@v1` follows the newest 1.x release. It uses the release-please App token with `contents: write`. Docs pin a full SHA.

**npm.** `publish-npm` in `release-please.yml` publishes the CLI as `@andrewconnell/agentic-rollcall` ([ADR 0009](adrs/0009-releases-publish-to-npm-by-trusted-publishing.md)). It checks out the release commit, installs without a cache and runs `npm publish --provenance` in the `npm-publish` environment. No npm token is stored: npm trusts the workflow through OIDC, and only this job gets `id-token: write`. It fails when `package.json` and the tag disagree, and does nothing when the version is already on npm, so a re-run is safe. The package leaves out `dist/index.js`, because GitHub runs the action from the repository.

**The Marketplace** lists an action from a GitHub Release, under the `name:` in `action.yml`. A person lists it once, by editing a release on GitHub and selecting **Publish this Action to the GitHub Marketplace**. Later releases update the listing.

**A forced version** comes from a `Release-As: X.Y.Z` footer in a squash commit's body. release-please opens the release PR at that version whatever the commit type. Use it only to force a version the commit types would not produce, such as v1.0.0.

## 6. Runbook

**Ship a change.** Open a PR with a Conventional Commit title, squash-merge, and if it bumped, merge the release PR that appears.

**Check what merging the release PR would close.** release-please renders `related #N` trailers as `closes #N` in the release PR body. Before merging, run `gh pr view <n> --json closingIssuesReferences` so the merge does not close an issue that is not done.

**Rotate the release-please App key.** Generate a new key on the App's settings page, run `gh secret set CI_RELEASE_PLEASE_APP_PRIVATE_KEY < key.pem`, then delete the old key.

**Fix catalog drift.** `catalog-canary.yml` runs on the 3rd of each month at 05:17 UTC, and on demand with an optional `url` input that overrides `CANARY_URL`. It opens the issue `Catalog drift: scanner checks changed`, labeled `bug`, or comments on the open one, when a scanner returns a check that `catalog/rules.json` does not map, or no longer returns a mapped one. Edit the catalog, then close the issue. A scanner that was unavailable is listed as not checked. With no `url` input and `CANARY_URL` unset, the run ends with a notice and scans nothing.

The canary also runs the own scanner (`rollcall`). The job summary lists each rule where its verdict differs from another scanner's, and the issue lists them too when there is drift. A difference opens no issue and needs no fix.

[`.github/agentic-rollcall-canary.yml`](../.github/agentic-rollcall-canary.yml) excludes `mcp-server-responds`, `openapi-works`, `api-errors`, `api-rate-limits`, `cors-policy`, `x402`, `mpp`, `agent-checkout`, `nlweb-ask` and `agent-search` from that run. The canary compares verdicts on what a site publishes, so it sends no `POST` to an MCP server, no `GET` to an operation of the site's API, no question that can cost money and no search. A new rule whose check sends one of these belongs in that file.

### Check the Ahrefs add-on with a real key

No test calls Ahrefs, so some facts about its API are known only from a run with a real key. Run this once before the first release that has the add-on, and again after a change to [`src/addons/ahrefs.ts`](../src/addons/ahrefs.ts). Each request can spend API units of your plan: one run spent 50 when this was checked, as Ahrefs reports it in the `X-Api-Units-Cost-Total` header, and Ahrefs can change that. Commit neither the key nor the number of the project.

A run with a real key on 2026-12-31 confirmed:

- `crawled` is the number of URLs that have the issue. An issue with 0 is not a finding.
- The answer has the field `issues` alone and is not paged: the whole list is in one answer.
- The name of the category and the three levels are as the code expects.
- A project that does not exist answers 403, not 404.
- One run costs 50 API units.

1. Write `/tmp/rollcall-ahrefs/rollcall.yml` with your public site and the number of its Site Audit project:

   ```yaml
   site: https://example.com
   addons:
     ahrefs:
       project: 1234567
   ```

1. From the root of the repository, in bash, run the scan and look for the key in all that it wrote:

   ```bash
   cd "$(git rev-parse --show-toplevel)"
   read -rs AHREFS_API_KEY && export AHREFS_API_KEY
   OUT=/tmp/rollcall-ahrefs
   npx -y node@24 dist/cli.js scan --scanners rollcall --config $OUT/rollcall.yml --output-dir $OUT/with > $OUT/log.txt 2>&1
   grep -rlFf <(printf '%s\n' "$AHREFS_API_KEY") $OUT    # must print nothing
   grep ahrefs $OUT/log.txt
   ```

1. Ask the API once by hand, to see what the add-on does not keep. Put the number of the project in place of `1234567`:

   ```bash
   curl -sS -D $OUT/headers.txt -o $OUT/answer.json \
     -H @<(printf 'Authorization: Bearer %s\n' "$AHREFS_API_KEY") \
     'https://api.ahrefs.com/v3/site-audit/issues?project_id=1234567&output=json'
   node -p "const a = require('$OUT/answer.json'); [Object.keys(a), a.issues?.length, a.issues?.[0]]"
   grep -iE '^(HTTP|link|x-)' $OUT/headers.txt
   ```

1. Open the Site Audit page of the same project in Ahrefs, at its latest crawl, and compare:

   | Look at | Expect | If not |
   | --- | --- | --- |
   | The count of each finding, `crawled` in the answer | The number of URLs that Ahrefs shows for that issue. **This must hold before a release.** | If it is the number of all crawled URLs, every issue is a finding with a false count. Read another field in `readEntry`. |
   | The findings as a whole | Every issue under "AI Discoverability" with at least one URL, and no other | Compare the names and the `category` in `answer.json` |
   | The category | Its name in `answer.json` is `AI Discoverability` | Change `CATEGORY_ID` |
   | `importance` | `Error`, `Warning` or `Notice`, and the level that Ahrefs shows | Change `LEVELS` |
   | The fields of the answer | `issues` alone. Any other field puts a note on every run. | Add a field that says nothing about completeness to those that `notesOf` knows |
   | The number of `issues`, and a `link` header or a field about pages | The whole list in one answer, issues with 0 URLs included | The list is cut or paged. A header that says so is not noticed today. |
   | `ahrefs:` lines in the log | One that says `calling api.ahrefs.com`, none that says `unavailable`, and no `note:` | See the note or the reason in the [README](../README.md#when-an-add-on-is-unavailable) |
   | "Unmapped findings of Ahrefs" | Only names in `UNMAPPED` of `test/addons/ahrefs-mapping.test.ts` | [Map the new name](catalog.md#map-an-add-ons-finding) |
   | The key is used | The reason is not `is shorter than 20 characters or holds common words` | Real keys share 8 characters in a row with the catalog. Change the rule in `readKey`. Look also whether your key begins with a fixed word, such as the name of the service, and say so in the issue without the rest of the key. |
   | `X-Api-Units-Cost-Total` in `headers.txt` | 50 | Correct the number here and in the [README](../README.md#ahrefs) |

1. Run the scan again without the `addons` key, into `$OUT/without`. The two tallies are equal, unless the site changed between the runs:

   ```bash
   sed '/^addons:/,$d' $OUT/rollcall.yml > $OUT/plain.yml
   npx -y node@24 dist/cli.js scan --scanners rollcall --config $OUT/plain.yml --output-dir $OUT/without --quiet
   for run in with without; do node -p "JSON.stringify(require('$OUT/$run/report.json').tally)"; done
   ```

1. Repeat the request with `curl` for each case below, and compare its status with `HINTS` in [`src/addons/ahrefs.ts`](../src/addons/ahrefs.ts). Correct a hint that misleads.

   - A wrong key, such as `Zq7Lw2Vb9Rt4Xc6Np8Ys`. Expected: 401.
   - The number of a project that does not exist. Expected: 403.
   - A project without a finished crawl, if you have one. An empty list gives the note `the answer held no issue at all`. An answer that lists issues with 0 URLs reads as a clean site.

1. Remove the key and the files: `unset AHREFS_API_KEY; rm -r /tmp/rollcall-ahrefs`.

### Repository settings (one-time bootstrap)

```bash
REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)
```

1. Allow squash merges only, take the squash title from the PR, delete branches on merge, and turn off the wiki and projects.

   ```bash
   gh api -X PATCH repos/$REPO -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=COMMIT_MESSAGES -F delete_branch_on_merge=true -F has_wiki=false -F has_projects=false
   ```

1. Enable Actions, require SHA pinning for third-party actions, and limit the default token to read access.

   ```bash
   gh api -X PUT repos/$REPO/actions/permissions -F enabled=true -f allowed_actions=all -F sha_pinning_required=true
   gh api -X PUT repos/$REPO/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false
   gh api -X PUT repos/$REPO/actions/permissions/fork-pr-contributor-approval -f approval_policy=first_time_contributors
   gh api -X PUT repos/$REPO/actions/permissions/artifact-and-log-retention -F days=60
   ```

1. Enable secret scanning and push protection, then turn on private vulnerability reporting.

   ```bash
   gh api -X PATCH repos/$REPO --input - <<< '{"security_and_analysis":{"secret_scanning":{"status":"enabled"},"secret_scanning_push_protection":{"status":"enabled"}}}'
   gh api -X PUT repos/$REPO/private-vulnerability-reporting
   ```

1. Create the `Lockdown main` ruleset on the default branch. The JSON body is pretty-printed here, and `--input -` reads it from the heredoc.

   ```bash
   gh api -X POST repos/$REPO/rulesets --input - <<'EOF'
   {
     "name": "Lockdown main",
     "target": "branch",
     "enforcement": "active",
     "conditions": {
       "ref_name": {
         "include": ["~DEFAULT_BRANCH"],
         "exclude": []
       }
     },
     "bypass_actors": [
       {
         "actor_id": 5,
         "actor_type": "RepositoryRole",
         "bypass_mode": "always"
       }
     ],
     "rules": [
       { "type": "non_fast_forward" },
       { "type": "required_signatures" },
       {
         "type": "pull_request",
         "parameters": {
           "required_approving_review_count": 0,
           "dismiss_stale_reviews_on_push": false,
           "require_code_owner_review": false,
           "require_last_push_approval": false,
           "required_review_thread_resolution": false,
           "allowed_merge_methods": ["squash"]
         }
       },
       {
         "type": "required_status_checks",
         "parameters": {
           "strict_required_status_checks_policy": false,
           "do_not_enforce_on_create": false,
           "required_status_checks": [
             { "context": "package-tests" },
             { "context": "Run scripts/ unit tests" },
             { "context": "Lint workflows with actionlint" },
             { "context": "Audit workflows with zizmor" },
             { "context": "Verify workflow lockfile" }
           ]
         }
       }
     ]
   }
   EOF
   ```

   > [!NOTE]
   > Required checks match the job's display `name:`, not its job id. If a job in `test-package.yml` or `test-scripts.yml` is renamed, update the ruleset in the same PR, or the check stays pending and blocks every merge. Create the ruleset only when both workflows are on `main`, for the same reason.

1. Install the release-please GitHub App on this repository by hand. Then set the variable `CI_RELEASE_PLEASE_APP_CLIENT_ID` and the secret `CI_RELEASE_PLEASE_APP_PRIVATE_KEY`.

1. Limit the `npm-publish` environment to `main`, so a workflow edited on another branch cannot publish.

   ```bash
   gh api -X PUT repos/$REPO/environments/npm-publish --input - <<< '{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'
   gh api -X POST repos/$REPO/environments/npm-publish/deployment-branch-policies -f name=main -f type=branch
   ```

1. Publish the first version by hand, because npm adds a trusted publisher only to a package that exists. Publish from an up-to-date `main` whose bundles match the newest release.

   ```bash
   git switch main && git pull
   git diff --stat "$(gh release view --json tagName -q .tagName)" -- src dist assets catalog   # prints nothing
   npm ci
   npm login
   npm publish
   ```

1. On npmjs.com, open the `@andrewconnell/agentic-rollcall` package settings and add a trusted publisher: GitHub Actions, organization or user `andrewconnell`, repository `agentic-rollcall`, workflow `release-please.yml`, environment `npm-publish`. Under **Allowed actions**, tick **Allow npm publish** and leave **Allow npm dist-tag** unticked. Then, under **Publishing access**, select **Require two-factor authentication and disallow tokens**. A new trusted publisher expires when no publish uses it within 2 days, so add it shortly before a release.

1. Set up GitHub Pages for the project site. Verify the parent domain at the account level first (**Settings** → **Pages** → **Verified domains**), so that no other account can claim the name. Then, in the repository's Pages settings, choose **GitHub Actions** as the source and set the custom domain `agentic-rollcall.andrewconnell.com`. Add a CNAME from that name to `andrewconnell.github.io`, DNS only, and turn on **Enforce HTTPS** once GitHub has issued the certificate. The record goes through Cloudflare only after that ([`site.md`](site.md#how-the-site-is-served)).
1. Set the variables in [`site.md`](site.md#analytics) to the site's analytics ids. Each is optional, and an unset one leaves its system off.
1. Set the variable `CANARY_URL` to the site the monthly catalog canary scans. Its URL is sent to the hosted scanners, and the runner itself requests it for `afdocs` and `rollcall`.

   ```bash
   gh variable set CANARY_URL --body https://example.com/
   ```

1. Confirm the ruleset and the merge settings took effect.

   ```bash
   gh api repos/$REPO/rulesets
   gh repo view $REPO --json squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed,deleteBranchOnMerge
   ```

## 7. Failure modes

**A release train stalls silently.** Symptom: the release PR merged, `.release-please-manifest.json` and the changelog updated, but there is no git tag and no GitHub Release, the PR is stuck on `autorelease: pending`, and the workflow still reports `success`. Cause: release-please could not re-parse the merged PR's title, either through a title pattern with two bracket groups or through **hand-editing a release PR title before merging**. Don't retitle release PRs. release-please opens no new release PR while a merged one is still labelled `autorelease: pending`: each run logs `There are untagged, merged release PRs outstanding - aborting`.

Recovery, with `X.Y.Z` the version in the manifest and `<major>` its first number:

1. Push the missing tag on the merged release commit, and create its GitHub Release.

   ```bash
   git tag vX.Y.Z <release-commit>
   git push origin vX.Y.Z
   gh release create vX.Y.Z --generate-notes
   ```

1. Move the floating major tag. `move-major-tag` runs only when release-please itself creates a release, so it never runs for this one.

   ```bash
   git tag -f v<major> <release-commit>
   git push -f origin v<major>
   ```

1. Relabel the merged release PR, so release-please stops waiting for it. The first command makes sure the label exists.

   ```bash
   gh label create "autorelease: tagged" --force
   gh pr edit <n> --remove-label "autorelease: pending" --add-label "autorelease: tagged"
   ```

**`publish-npm` fails with a 404 or "unable to authenticate".** npm has no trusted publisher for this workflow, the one it had expired unused, it names a different repository, workflow file or environment, or its allowed actions leave out **Allow npm publish**. npm then uploads without credentials and reports a 404 for the package. The tag and the GitHub Release are not affected. Fix it on npmjs.com (section 6), then re-run the failed job.

**release-please fails at the token step.** The job authenticates as a GitHub App, so a failure at `Create the release-please App token` means the App or its settings are wrong, and no release PR or tag gets made until it is fixed. The App needs **Contents** and **Pull requests** read and write, must be installed on this repo, and its client ID and private key live in `CI_RELEASE_PLEASE_APP_CLIENT_ID` and `CI_RELEASE_PLEASE_APP_PRIVATE_KEY`. The token step requests only those two scopes. Requesting a scope the App lacks fails token creation outright.

## Reference

- ADRs: [index](adrs/README.md)
- Config: `release-please-config.json`, `.release-please-manifest.json`
- Tooling: `scripts/release-title-pattern.test.mts`

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Agentic Rollcall (Rollcall for Agent Readiness) is a GitHub Action and CLI that judges a site's agent readiness and writes one report that says what is wrong once. In aggregate mode, the default, it runs three scanners that others make. In own mode (`scanners: rollcall`) it runs its own scanner: the engine in `src/own/` and one check per rule in `src/rules/`. The founding design is [`docs/specs/agentic-rollcall-design.md`](docs/specs/agentic-rollcall-design.md), and the design of own mode is [`docs/specs/issue-044-20261230-own-scanner-design.md`](docs/specs/issue-044-20261230-own-scanner-design.md). What a caller sees is in [`README.md`](README.md), the rule catalog in [`docs/catalog.md`](docs/catalog.md) and the decisions in [`docs/adrs/`](docs/adrs/README.md).

It is a JavaScript Action and a CLI that share one code path, and the CLI is the npm package `@andrewconnell/agentic-rollcall`. This repo is public: no tokens, account ids or references into private repos' contents are committed.

The product rules:

- Aggregate mode never judges: every verdict comes from one of the three scanners.
- Own mode judges only through a check in `src/rules/` that is named by its rule id.
- An add-on finding never changes a verdict or a count, and an add-on that is unavailable never fails a run.
- No blended score or grade.
- A scanner that is unavailable, or a check with status `error`, never fails the run and never fails `fail-on`.
- A scanner check the catalog does not map is reported in `unmapped`, never dropped.
- Hosted scanners are called only with `http(s)` URLs.
- Never copy code or text from `github.com/isagentready/isagentready` (AGPL-3.0), or a scanner's prose into the catalog.
- Docs name the source of truth, never exact counts of checks or rules.
- `README.md` states behavior (inputs, limits, deadlines, verdicts). A change to that behavior under `src/` updates it in the same PR.

The conventions (rules, CI, release tooling, guards) were copied from the companion project `andrewconnell/purge-or-keep`. Keep them in step: when a convention changes in one repo, carry it to the other.

## Build & Dev Commands

```bash
npm install                      # install dependencies
npm run build                    # bundle src/ into dist/ (esbuild)
npm run typecheck                # type-check src/ and test/ (tsc --noEmit)
npm test                         # run the tests (Vitest, Node)
npm run test:coverage            # the same, with the 100% coverage gate CI runs
npm run typecheck:scripts        # type-check scripts/**/*.mts (tsconfig.scripts.json, noEmit)
npm run test:scripts             # node --test over scripts/ (repo guards and tooling tests)
npm run lint:workflows           # actionlint over .github/workflows and the example workflow
npm run lint:workflows:security  # zizmor over .github/ at medium severity and above
npm run actions:lock             # regenerate .github/workflows/actions.lock (gh actions-lock)
npm run actions:lock:verify      # verify the lockfile without rewriting it
```

Repo tooling is TypeScript run directly by Node type stripping: `node scripts/foo.mts`. See `.claude/rules/TYPESCRIPT.md`.

`dist/` is committed: after any change under `src/` (the own scanner in `src/own/` and `src/rules/` included), to `catalog/rules.json` or to an entry in `catalog/fixes/`, run `npm run build` and commit `dist/` with it. The build also writes `catalog/fixes.generated.json` from the entries: commit it too, and never edit it by hand. The tool reads its version from `package.json` when it runs, so a release does not change `dist/`. The bundles hold every package they import, so a package that `src/` imports goes in `devDependencies`: an npm install of the CLI then adds nothing else.

The project site's response headers, its content policy and its markdown answers come from a Cloudflare Worker shared by the project sites, not from this repo. Never try to set a header in `site/`. Before you add a third-party host to the site, have it added to the shared content policy. See [`docs/site.md`](docs/site.md#how-the-site-is-served).

The project site has its own commands, run from `site/`: `npm run dev`, `npm run build`, `npm run typecheck`, `npm test` and `npm run test:visual`. `site/test/facts.test.ts` checks the page against `README.md`, `action.yml` and the example workflow, so a change to those can need a change to the page.

## Repo Structure

```text
src/               the action's and CLI's sources (main.ts and cli.ts are the entry points)
src/own/           the own scanner's engine: config file, page selection, fetch layer, rule selection
src/addons/        the add-ons: outside findings shown beside the rules of the own scanner
src/rules/         the own scanner's checks, one file per rule id, and their registry (index.ts)
test/              Vitest tests for src/
dist/              the bundles and their licence notices (committed; CI fails when stale)
catalog/           rules.json, the rule catalog; fixes/, how to fix each rule; and
                   fixes.generated.json, built from fixes/ (docs/catalog.md)
assets/            the font that report.html embeds, and its licence
examples/          files callers copy; the README tables and these are checked against action.yml
action.yml         the action's metadata (node24)
scripts/           repo tooling and guard tests (.mts)
site/              the project site, its own npm package, deployed to GitHub Pages (docs/site.md)
docs/              documentation, specs, and ADRs (docs/adrs/)
.github/           workflows and composite actions
.claude/           Claude Code rules and commands
```

## Rules

Topic-specific rules live in `.claude/rules/`: `ADR.md`, `COMMITS.md`, `MARKDOWN.md`, `SUPERPOWERS.md`, `TYPESCRIPT.md`. They are project instructions and take precedence over skill defaults.

## Branching Strategy

`main` is the base for all work.

- Branch work from `main` in a worktree: `git worktree add <path> -b <branch> main`
- PRs target `main`: `gh pr create --base main`
- Merges are squash-only, and the squash title comes from the PR title. Use `/squash-merge`.

## Commit Conventions

Conventional Commits. Link work items in the footer: `related #123` for most commits, `closes #123` or `fixes #123` only when the commit alone resolves the issue. See `.claude/rules/COMMITS.md`. Skip CI: `[skip ci]`, on hand-written commits only (never on a release PR or commit). It is the only skip marker this repo uses; see [`docs/build-code-release.md`](docs/build-code-release.md) section 4.

## Versioning & Releases

> **Master reference:** [`docs/build-code-release.md`](docs/build-code-release.md) — the end-to-end release process, a runbook, the one-time repository settings, and recovery steps for the known failure modes. This section is the condensed rule set.

The action is one release unit: component `agentic-rollcall`, root `.`, tags `vX.Y.Z` with no component prefix, because `uses: andrewconnell/agentic-rollcall@vX.Y.Z` and the Marketplace expect that form. release-please (manifest mode) derives the version from squash-merge Conventional Commit titles: `feat`→minor, `fix`/`perf`/`revert`→patch, `!` or `BREAKING CHANGE:`→major. **`chore`, `docs`, `refactor`, `style`, `test`, `ci`, and `build` do not bump** — a hidden-only commit set produces no release at all, not a patch. If a refactor changes behavior, title it `fix:` or `feat:`. The first release is `0.1.0` (`initial-version`). Before 1.0, `bump-minor-pre-major` turns a breaking change into a minor bump: v1.0.0 is a deliberate launch step, never an accident.

`exclude-paths` in the root package's `release-please-config.json` removes whole directories from the release. Exclusion is **directory-based only**: release-please matches a path prefix (`<path>/`), never file equality, so a root-level file like `README.md` or `CLAUDE.md` is NOT (and cannot be) path-excluded. What keeps a docs-only edit to those files from cutting a release is the **commit type** (`docs:` and `chore:` are hidden, so no release), not the exclude list. Don't add a bare filename to `exclude-paths` expecting it to work. The direction of causation matters: **the bump is decided by commit type; `exclude-paths` only subtracts.** A path being listed is not what causes a bump, and a `docs:` change under a listed path still bumps nothing.

The only deployment is the project site: `site-pages.yml` publishes `site/` to GitHub Pages on pushes to `main` that touch it or the root `package.json`, so a release redeploys it with the new version. A release is a tag, a GitHub Release, a move of the floating major tag (`v1`) and an npm publish of the CLI by trusted publishing ([ADR 0009](docs/adrs/0009-releases-publish-to-npm-by-trusted-publishing.md)). `[skip ci]` is unusable on a release PR or commit — it would skip release-please's own release job.

**A `pull-request-title-pattern` carries NO bracket group.** release-please re-parses its own generated title when the release PR merges, and that is how it recovers the version to tag. The parser shipped in every published `release-please-action` (v4 through v5) escapes only the **first** `[` and the **first** `]`. A second group compiles as a regex character class, the anchored pattern can never match, and the release train stalls **silently**: no tag, no GitHub release, the PR stuck on `autorelease: pending`, and every later run re-finds and re-fails on that same PR while still reporting `success`. This repo's pattern carries no bracket group at all: `chore: release${component} ${version}`, which renders as `chore: release 0.1.0` because the tag carries no component. A guard test round-trips the configured pattern through the shipped parser and fails the build if it regresses. Upstream fixed this on release-please `main`, but it is unreleased, so do not assume an action bump lifts the constraint.

**Never retitle a release PR.** The title is how release-please recovers the version after the merge. Editing it (even a typo fix) can break the parse and stall the release train the same way.

**`related #N` becomes `closes #N` in the release PR body.** release-please renders `related #N` trailers as `closes #N` in the release PR body. Before merging a release PR, check its `closingIssuesReferences` (`gh pr view <n> --json closingIssuesReferences`) so merging it does not close an issue that is not done.

Config lives in `release-please-config.json` + `.release-please-manifest.json`, both path-keyed.

## CI/CD

> See [`docs/build-code-release.md`](docs/build-code-release.md) for the flow as a diagram and the runbook.

GitHub Actions tests every PR and every push to `main`. `test-package.yml` type-checks, builds and tests the action and CLI, and fails when the committed `dist/` differs from a fresh build. `test-scripts.yml` runs the guards, actionlint, zizmor and the lockfile check. `test-site.yml` tests the project site in `site/`; it runs only for changes to the site or a file the page quotes, so it is not a required check. `site-pages.yml` deploys the site. `site-scan-monthly.yml` scans the live site with this action once a month in both modes, by calling `site-scan-scanners.yml` and `site-scan-rollcall.yml`, which also run by hand. `site-pages.yml` calls the second one after a push deploys the site. See [`docs/site.md`](docs/site.md).

`catalog-canary.yml` runs monthly and on demand: it scans the URL in the `CANARY_URL` repository variable with all three scanners and the own scanner and opens an issue labeled `bug`, or comments on the open one, when `catalog/rules.json` no longer matches the checks the three return. `scripts/canary-report.mts` writes the issue body, and lists in the job summary where the own scanner's verdicts differ from the others'. `.github/agentic-rollcall-canary.yml` keeps the own scanner from sending a `POST`, a question or a search, or asking an operation of the site's API. With the variable unset it scans nothing.

### Action pins

Every `uses:` in `.github/workflows/` and `.github/actions/` pins a third-party action to a full commit SHA with its release tag as a trailing comment: `uses: actions/checkout@<40-char sha> # v7.0.1`. Never pin a new step to a tag like `@v7` — a tag can be moved to different code, a SHA cannot. Copy the SHA and comment from an existing step for the same action. `.github/dependabot.yml` updates the SHA and the comment together once a month, in one grouped `ci:` PR, which cuts no release. `scripts/actions-pinned.test.mts` enforces the pin.

### Workflow lockfile

`.github/workflows/actions.lock` records, for every workflow, each action it runs, including the actions those actions call, with the locked commit and the source repository's `owner_id` and `repo_id`. Actions runs the locked commit and rejects a repository that was renamed or recreated under the same name. It is machine-generated by the [`gh actions-lock`](https://github.com/github/gh-actions-lock) extension (`gh extension install github/gh-actions-lock`); never edit it by hand.

- **Regenerate after any `uses:` change** in a workflow or a composite action, and after adding a workflow: `npm run actions:lock`. Commit the lockfile with the change. Always go through the script: it passes `--no-narrow`, without which the tool rewrites a SHA pin to its tag and breaks the pin rule above, and `--ignore-local-actions`, without which it fails on `./` actions.
- **CI:** the `actions-lock` job in `test-scripts.yml` runs the same flags with `--verify` on every PR and every push to `main`, and fails when the lockfile is stale or a locked commit no longer verifies upstream. Run it locally with `npm run actions:lock:verify`. The job pins the extension to a release; bump it deliberately.
- **Composite actions stay `./`, and their dependencies go in a `lock-local-deps` job.** The tool never follows a `./` action, and a job fails at a `./` step whose remote actions have no entry in its workflow's lockfile. So each workflow that calls a composite action using remote actions ends with a never-run `lock-local-deps` job (`if: false`) whose steps `uses:` the same refs. When you change a remote `uses:` inside `.github/actions/`, or call one of those actions from another workflow, update that job in the same commit; `scripts/actions-lock-local-deps.test.mts` fails until they match. `npm run lint:workflows` ignores actionlint's constant-`if` message for it.
- **Check local action paths.** actionlint reads a local action's `action.yml` only to type-check the calling step's input names, and silently skips one it cannot read, so a typo'd `uses: ./.github/actions/...` path lints clean and fails only in CI. This prints `OK` for each local action a workflow calls, and `MISSING` for a bad path:
  ```bash
  for p in $(grep -rhoE 'uses: \./\.github/actions/[a-z-]+' .github/workflows/ | sed 's|uses: \./||' | sort -u); do
    [ -f "$p/action.yml" ] && echo "OK   $p" || echo "MISSING $p/action.yml"
  done
  ```
- **Never switch to `$/`.** `$/.github/actions/...` would let the tool follow the action, but the runner downloads the whole repository archive at the workflow commit to run it, and a large tree can exceed the runner's 2 GiB buffer, failing every such job in "Set up job". Keep local actions as `./`.
- **Dependabot** is documented to regenerate the lockfile in the same `ci:` PR as a version bump, and it bumps the `lock-local-deps` refs with the composite actions' because both live under its configured directories. If a `ci:` PR fails the `actions-lock` job or the guard test, check out its branch, fix it, run `npm run actions:lock`, and push.
- **Container images** (`services:`, `container:`) are not locked; the tool reports them as warnings.
- **Moved refs:** a moved tag or rewritten upstream history is an error. Review the upstream change, then `gh actions-lock --no-narrow --ignore-local-actions --relock` (or `--accept-moved` for rewritten history, never in automation).

### Workflow security audit (zizmor)

`npm run lint:workflows:security` runs [zizmor](https://docs.zizmor.sh/) over `.github/` at medium severity and above, and the `zizmor` job in `test-scripts.yml` runs the same audit on every PR and every push to `main`, failing on any unsuppressed finding. zizmor is pinned twice, in that script and in the job's `version` input; a guard test fails when they differ, and Dependabot bumps neither.

- **Permissions:** every workflow sets `permissions: contents: read` at the top, and a job that needs more asks for it in its own `permissions:` block. Never grant `id-token: write` or write scopes at the workflow level.
- **Checkouts:** every `actions/checkout` sets `persist-credentials: false`.
- **Expressions in `run:`:** pass `${{ … }}` values that come from inputs or events through `env:`, never inline.
- **Suppressions** go inline as `# zizmor: ignore[<audit>]` with a reason in a nearby comment; repo-wide settings (the disabled `self-repository` audit, which suggests `$/` over `./`; see *Workflow lockfile* for why `$/` can't be used) are in `.github/zizmor.yml`.

## Notes

- Superpowers specs live in `docs/specs/`. Plans live in `docs/superpowers/plans/` on the PR branch only and never reach `main`.
- TypeScript only (`.claude/rules/TYPESCRIPT.md`).

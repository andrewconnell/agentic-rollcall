# Contributing to Agentic Rollcall

This file covers what a change needs before it merges. The architecture and commands are in [`CLAUDE.md`](CLAUDE.md), and the release process is in [`docs/build-code-release.md`](docs/build-code-release.md).

## Issue first

Open an issue before you start, and reference it in your branch name (`issue-123-short-slug`) and your commits. Branch from `main` and open the PR against `main`.

## Commits and pull requests

- Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/). The title is at most 50 characters, with no emoji.
- Write the body as bullets: short statements, lowercase first character, lines at most 72 characters.
- Link the issue in the footer: `related #123`, or `closes #123` only when the commit alone resolves it.
- Sign your commits.
- Merges are squash-only and the squash title comes from the PR title, so the PR title must be a valid Conventional Commit. It decides the version: `feat` is minor, `fix`, `perf` and `revert` are patch, `!` or `BREAKING CHANGE:` is major (minor before 1.0), and everything else bumps nothing. A change that alters behavior is `fix:` or `feat:`, never `refactor:`.

## Licence rule

This project is MIT, and its [rule catalog](docs/catalog.md) holds ids, its own words and links only.

- Never open or copy from [github.com/isagentready/isagentready](https://github.com/isagentready/isagentready). It is AGPL-3.0.
- Never copy or closely paraphrase a scanner's text into the catalog or the docs. Fix guidance is a link.
- Follow the full rule in [`docs/catalog.md`](docs/catalog.md#licence-rule) before you add a scanner check.

## Tests are required

Every change that adds or alters behavior ships with tests, and `src/` keeps 100% coverage. Run these before you push:

```bash
npm install
npm run typecheck                # src/ and test/
npm run build                    # src/ to dist/; commit it
npm run test:coverage            # tests with the coverage floor
npm run typecheck:scripts        # scripts/**/*.mts
npm run test:scripts             # guard tests and tooling tests
npm run lint:workflows           # actionlint
npm run lint:workflows:security  # zizmor
```

## Repo guards

`npm run test:scripts` runs the guard tests in `scripts/`. Each fails the build on a specific mistake:

| Guard | Fails when |
| --- | --- |
| `action-yml.test.mts` | `action.yml` and `src/main.ts` disagree on inputs or outputs, a default changes, or the bundle is missing |
| `actions-lock-local-deps.test.mts` | a workflow's `lock-local-deps` job is missing or out of step with its composite actions |
| `actions-pinned.test.mts` | a third-party `uses:` is not pinned to a 40-character commit SHA with a version comment |
| `actionlint-ci.test.mts` | `test-scripts.yml` loses its checksum-verified actionlint job, or the ruleset runbook stops requiring it |
| `bundle-action.test.mts` | a committed bundle looks for the `package.json` of `afdocs` |
| `examples.test.mts` | a file in `examples/` or a README table or step differs from `action.yml`, or the example workflow drops out of actionlint |
| `package-contents.test.mts` | the npm package misses a file the CLI needs, ships the action bundle or sources, or asks npm to install a dependency |
| `release-title-pattern.test.mts` | the release PR title pattern cannot round-trip through release-please's parser |
| `third-party-notices.test.mts` | `dist/licenses.txt` misses a package that a committed bundle contains |
| `typescript-only.test.mts` | a tracked `.js`, `.mjs`, `.cjs` or `.jsx` file is not on the allowlist |
| `unchecked-rules.test.mts` | `scripts/unchecked-rules.txt` is not the list of the rules that Rollcall's own scanner could check and has no check for |
| `zizmor-version.test.mts` | the zizmor version differs between `package.json` and the workflow |

After you change a `uses:` line or add a workflow, run `npm run actions:lock` and commit the lockfile. See [`CLAUDE.md`](CLAUDE.md) for the action pin and lockfile rules.

## Code and docs conventions

- Repo code is TypeScript only. The action and CLI bundle to `dist/`, and tooling is `.mts` run with `node scripts/foo.mts`. Erasable syntax only, `strict: true`.
- Never commit real tokens, cookies, IP addresses or e-mail addresses. Check a recorded scanner response before you commit it.
- Markdown ordered lists number every item `1.`, and prose paragraphs are one line each, with no hard wrapping.
- Record an architecturally significant decision as an ADR in `docs/adrs/`.

## Security issues

Do not open a public issue for a vulnerability. See [`SECURITY.md`](SECURITY.md).

---
number: "0009"
title: Releases publish to npm by trusted publishing
status: Accepted
approval_date: 2026-12-29
---

# Releases publish to npm by trusted publishing

## Context

- The CLI should run with `npx`, not only from a clone, at the same version as the action.
- `dist/cli.js` is a bundle that holds every package it imports.

### Constraints & Considerations

- npm adds a trusted publisher only to a package that exists, so a person publishes the first version by hand.
- Trusted publishing needs npm 11.5.1 or later.
- A publish job that restores a dependency cache can ship what a poisoned cache holds.

### Options Considered

**Option 1: Trusted publishing (OIDC) from the release workflow**

- Pros: no stored credential; every version carries a provenance statement; versions match the tags
- Cons: one-time setup on npmjs.com

**Option 2: An npm token in a repository secret**

- Pros: works from the first version
- Cons: a long-lived credential that can leak

**Option 3: Publish by hand after each release**

- Pros: no workflow change
- Cons: versions drift from the tags; no provenance

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | 1 |
| Rationale | No npm credential exists to steal or rotate, and a user can check where a version was built. |
| Rejected Alternatives | 2: a stored token. 3: drift. |

- `publish-npm` in `release-please.yml` runs after release-please creates a release, in the `npm-publish` environment, which allows `main` only.
- The package is `@andrewconnell/agentic-rollcall`. Its command is `agentic-rollcall`.
- Every release goes to the `latest` dist-tag, 0.x releases included, so the plain `npx` command works.
- The package holds the CLI bundle, its licence notices and the font. It leaves out the action bundle, because GitHub runs the action from the repository.
- The package has no `dependencies`. What the bundle holds is in `devDependencies`, and Dependabot proposes each of those packages in its own pull request.

## Consequences

Positive Impacts:

- `npx` downloads one package.
- A re-run of the job is safe: it does nothing when the version is on npm.

Trade-Offs:

- Without a valid trusted publisher, `publish-npm` fails on a release. The tag and the GitHub Release are not affected.

## References

- Issue: [#21](https://github.com/andrewconnell/agentic-rollcall/issues/21)
- [npm trusted publishing](https://docs.npmjs.com/trusted-publishers)
- Process: [`docs/build-code-release.md`](../build-code-release.md)

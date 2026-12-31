---
number: "0018"
title: Every rule ships a fix entry, built into the bundles
status: Accepted
approval_date: 2026-12-31
---

# Every rule ships a fix entry, built into the bundles

## Context

### Problem

- A prompt that only says what is wrong leaves the fix to the guess of an agent.
- The scanners' fix texts are theirs, and the catalog holds own words only ([ADR 0002](0002-catalog-holds-ids-and-own-words-only.md)).
- The action and the CLI run as committed bundles, and neither may depend on a file that is not there.
- An entry is the instruction channel of a prompt. Text in it that a reviewer cannot see would reach an agent as an instruction.

### Goals

1. Have steps and a check for each rule that can fail or warn.
1. Notice at once when a new rule has none.
1. Let a reviewer see all that an agent will read.

### Options Considered

| Option | Why or why not |
| --- | --- |
| One markdown file for each rule, built into the bundles | Chosen |
| Link to each scanner's fix page only | A rule that only the own scanner checks has no such page, and an agent would follow text that is not ours |
| Keep the steps in `catalog/rules.json` | Long markdown in JSON is hard to write and to review |
| Read the markdown files when the tool runs | They would have to be in the action's archive and the npm package, which leave them out |
| Leave entries optional | New rules would come without one |

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | `catalog/fixes/<rule-id>.md` for each rule. The build checks the entries and writes two of their parts to `catalog/fixes.generated.json`, which the bundles hold |
| Rationale | An entry is easy to review as markdown and cannot be missing when the tool runs |
| Key Assumptions | Short general steps fit most sites. The references of the rule have the rest |
| Approval | 2026-12-31 |

- **Required:** a guard test fails when a rule has no entry. The code still writes a prompt for a rule without one, without the two parts.
- **Built and committed:** `npm run build` writes the generated file, and it is committed and never edited by hand. A guard test fails when it is older than the entries.
- **What ships:** the parts **Fix** and **Check it worked**. **What we did here** is about this project's own site and never goes into the generated file, the bundles or a prompt.
- **No hidden text:** the build rejects an entry with an invisible or misleading character, an HTML entity for one, HTML outside code, or a form of markdown that can hide text, such as a link title or a link definition.
- **Limits:** the two parts have a maximum length, and so has the generated file, because every entry goes into both bundles.

## Consequences

Positive Impacts:

- Prompts work without a network and in both modes.
- A pull request that changes what an agent is told shows it as readable text.

Trade-Offs:

- A new rule costs an entry, and a change to one needs a build and a commit of `dist/`.
- The entries make the bundles larger.
- The format is strict, and some valid markdown is refused.

Risks & Mitigations:

- The tooling checks the form and not the facts. Whether a step is right stays a matter for the reviewer.
- A standard changes and an entry does not. The references of the rule are the authority when the two differ.

## References

- PR: [#59](https://github.com/andrewconnell/agentic-rollcall/pull/59)
- Issues: [#51](https://github.com/andrewconnell/agentic-rollcall/issues/51), [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)
- Format: [`docs/catalog.md`](../catalog.md#fix-entries)
- Related: [ADR 0002](0002-catalog-holds-ids-and-own-words-only.md), [ADR 0017](0017-a-fix-prompt-quotes-a-scan-only-as-data.md), [ADR 0019](0019-a-check-step-is-read-only-and-runs-no-downloaded-code.md)
- Code: [`scripts/fix-entries.mts`](../../scripts/fix-entries.mts), [`scripts/fix-registry.mts`](../../scripts/fix-registry.mts), [`src/fixes.ts`](../../src/fixes.ts)

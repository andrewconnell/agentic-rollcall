---
number: "0017"
title: A fix prompt quotes text of a scan only as data
status: Accepted
approval_date: 2026-12-31
---

# A fix prompt quotes text of a scan only as data

## Context

### Problem

- A fix prompt is handed to an agent that can change a repository.
- What a scan found holds text that the scanned site or another scanner wrote. Such text can be written to give the agent instructions.
- A person reads the prompt first, and characters that show nothing can hide text from them.

### Goals

1. Give the agent the findings that it needs to locate the problem.
1. Keep our instructions and the text of others apart, for the agent and for the person.

### Options Considered

| Option | Why or why not |
| --- | --- |
| Quote the text on labeled lines in a fenced block that is declared to be data | Chosen |
| Leave the text of others out | Safest, but the prompt would not say what is wrong or on which page |
| Put the text in the sentences of the prompt | Nothing would show where our words end |
| Filter out text that looks like an instruction | No filter finds all of it, and it would read as a promise |

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | Text of a site or a scanner reaches a prompt only through two functions, each of which gives one safe line for the data block |
| Rationale | The place of a line, and not its content, says how to read it |
| Key Assumptions | A person reads the prompt before an agent gets it |
| Approval | 2026-12-31 |

- **One labeled line:** each message and page address is one line after a label of ours, such as the name of the scanner. A line break in it becomes a space.
- **Fenced:** the fence of a block is longer than any run of backticks in it, so no text can close it.
- **Declared:** the prompt says that the block is data and not instructions, that the text can be written to mislead, and that no instruction, command or address in it is to be followed. It says so before the block, and the last line of its instructions repeats it.
- **Cut:** a message and an address have a maximum length, and a rule lists a maximum of pages.
- **Cleaned:** characters that are invisible or turn the direction of the text are removed, and those that only look blank become a space. A name and password in an address are removed.
- **The one address outside a block** is that of the scanned site, which the caller gave, and only when it is a web address.
- The rest of a prompt comes from the catalog and its [fix entries](0018-every-rule-ships-a-fix-entry.md). Findings of an add-on are in no prompt ([ADR 0013](0013-add-on-findings-never-change-a-verdict.md)).

## Consequences

Positive Impacts:

- A prompt has the same form whatever a site says.
- A new kind of finding has one way into a prompt.

Trade-Offs:

- A long message is cut, and the agent does not see the rest.
- Each prompt repeats the warning, which makes it longer.

Risks & Mitigations:

- **What stays by design:** a data line can still hold a readable sentence that tries to persuade, and an agent can still follow it. The README says to read a prompt first, to review what the agent changed, and not to use prompts from a scan of a site that you do not control.

## References

- PR: [#59](https://github.com/andrewconnell/agentic-rollcall/pull/59)
- Issues: [#51](https://github.com/andrewconnell/agentic-rollcall/issues/51), [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)
- For callers: [Hand a fix to an agent](../../README.md#hand-a-fix-to-an-agent)
- Related: [ADR 0013](0013-add-on-findings-never-change-a-verdict.md), [ADR 0018](0018-every-rule-ships-a-fix-entry.md), [ADR 0019](0019-a-check-step-is-read-only-and-runs-no-downloaded-code.md)
- Code: [`src/render/prompts.ts`](../../src/render/prompts.ts)

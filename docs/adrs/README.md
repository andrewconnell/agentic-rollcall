# ADR Index & Summary

> **Purpose**: Quick reference for locating Architecture Decision Records without reading every document.

Architecture decisions for Agentic Rollcall. Use the [template](0000-adr-template.md) for new records. Name files `####-description.md`, all lowercase, dashes between words. Next number is the highest existing plus one.

---

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-aggregate-three-scanners-run-no-checks.md) | Aggregate three scanners and run no checks | Superseded by [0011](0011-rollcall-has-an-own-scanner.md) |
| [0002](0002-catalog-holds-ids-and-own-words-only.md) | The catalog holds ids and own words only | Accepted |
| [0003](0003-no-blended-score.md) | No blended score or grade | Accepted |
| [0004](0004-scope-difference-is-not-disagreement.md) | A scope difference is not a disagreement | Accepted |
| [0005](0005-afdocs-cell-uses-afdocs-own-verdict.md) | The afdocs cell uses afdocs' own verdict | Accepted |
| [0006](0006-input-errors-stop-the-run.md) | Input errors stop the run, scanner outages do not | Accepted |
| [0007](0007-a-rule-is-accepted-whole.md) | A rule is accepted whole | Accepted |
| [0008](0008-every-rule-belongs-to-one-job.md) | Every rule belongs to one job | Accepted |
| [0009](0009-releases-publish-to-npm-by-trusted-publishing.md) | Releases publish to npm by trusted publishing | Accepted |
| [0010](0010-the-site-uses-the-shared-consent-script.md) | The product site uses andrewconnell.com's shared consent script | Accepted |
| [0011](0011-rollcall-has-an-own-scanner.md) | Rollcall has an own scanner, built rule-first | Accepted |
| [0012](0012-profiles-select-rules-and-exclusions-remove-them.md) | Profiles select rules, and exclusions remove them | Accepted |
| [0013](0013-add-on-findings-never-change-a-verdict.md) | Add-on findings never change a verdict | Accepted |
| [0014](0014-the-own-scanner-asks-only-safe-api-operations.md) | The own scanner asks only safe operations of a live API | Accepted |
| [0015](0015-the-only-post-is-a-fixed-mcp-exchange.md) | The only POST is a fixed exchange with an MCP server | Accepted |
| [0016](0016-private-addresses-are-refused-after-resolving.md) | Private addresses are refused, and hosts are resolved before they are asked | Accepted |
| [0017](0017-a-fix-prompt-quotes-a-scan-only-as-data.md) | A fix prompt quotes text of a scan only as data | Accepted |
| [0018](0018-every-rule-ships-a-fix-entry.md) | Every rule ships a fix entry, built into the bundles | Accepted |
| [0019](0019-a-check-step-is-read-only-and-runs-no-downloaded-code.md) | A check step is read-only and never downloads and runs code | Accepted |
| [0020](0020-response-headers-come-from-a-shared-worker.md) | The site's response headers come from a shared Worker | Accepted |

---

## References

- Design: [`docs/specs/agentic-rollcall-design.md`](../specs/agentic-rollcall-design.md)
- Release process: [`docs/build-code-release.md`](../build-code-release.md)
- ADR rules: [`.claude/rules/ADR.md`](../../.claude/rules/ADR.md)

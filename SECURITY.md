# Security policy

## Supported versions

Only the latest release receives security fixes.

## Reporting a vulnerability

Report vulnerabilities privately through GitHub's private vulnerability reporting: open the repository's Security tab, choose **Report a vulnerability**, and describe the issue. Do not open a public issue or pull request for a vulnerability.

Include what you found, the version or commit, steps to reproduce, and the impact you see. Expect an acknowledgment within a few days. Fixes ship as a normal release, and the advisory credits the reporter unless you ask otherwise.

## Scope

Agentic Rollcall runs in the user's own GitHub Actions job or on the user's machine. Reports about the code in this repository are in scope: the action, the CLI, their committed bundles and this repo's CI workflows. Of particular interest is anything that:

- sends a URL, or a part of one, somewhere the [README](README.md#where-your-urls-are-sent) does not say
- lets text from a scanner or a scanned site run a workflow command, or add active content to the report or the badge

Report a vulnerability in a scanner to the people who run it. Never include real tokens or private URLs in a report.

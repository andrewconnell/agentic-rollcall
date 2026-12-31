---
rule: sdk-or-cli
description: Use when a scan finds no SDK or command-line tool for a product, or finds only one of the two.
applies: Products with an API or a tool that developers install. Other sites can accept the rule.
needs: content
---

# An SDK or command-line tool is offered

## Fix

1. List the packages that the product really has, with the registry each is published in.
1. Give each package a section or page that shows its install command in a code block and one short example of its use.
1. Link each section to the package's page in its registry, and make the registry page link back to the site.
1. Name the packages in `llms.txt` too, if the site has one.

Do not publish a package only to pass this rule. When the product has a command-line tool and no SDK, or the reverse, document the one it has and accept the rest of the finding.

## Check it worked

This asks the npm registry for the package that the page names, and installs nothing:

```sh
npm view "PACKAGE-NAME-HERE" version
```

Replace `PACKAGE-NAME-HERE`: npm refuses a name in capitals. The command prints the published version and no error. For another registry, open the page of the package there. The install command on the page has the same package name. Trying that command and the example runs code from the registry, so leave it to the owner, in an empty folder.

## What we did here

Accepted. Rollcall has a CLI, which the site shows, and no SDK. The check asks for both. We listed it in our accept file with that reason ([#32](https://github.com/andrewconnell/agentic-rollcall/issues/32)). The steps above are not tested here.

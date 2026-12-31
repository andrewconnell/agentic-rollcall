# Both modes on the project site — design

- Issue: [#69](https://github.com/andrewconnell/agentic-rollcall/issues/69), part of [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)
- Approved: 2026-12-31

## Intent

Rollcall works in two modes, and the site described one. A visitor should learn at once that they can use the three scanners or Rollcall's own, and how to pick.

## Design

- **Hero:** "Three scanners, or our own. One list of what to fix." The description, page title and social image follow it.
- **"Two ways to scan":** a new section before "How it works", with one card for each mode: who judges the site, where its URLs go, and the setting. The three scanners come first, because they are the default. The section has no header link, because the header has room for the present ones only.
- **"How it works":** the intro says that the steps describe the default mode.
- **Features:** six cards, as before. Disagreements join the card about who gave each verdict, and local scans move to the new section. Profiles and fix prompts take the two free cards.
- **Quick start, `llms.txt` and the privacy page:** each offers `scanners: rollcall`. The runbook has the agent ask which mode to use, and says what the own scanner sends to the site.
- **Left to the README:** the Ahrefs add-on, which needs a paid plan.

## Approaches

- **A section for the modes (picked).** The choice is in one place, and the rest of the page stays short.
- **Both modes inside each section.** Every step and card would carry an "or".
- **A page for own mode.** The home page would still describe one mode.

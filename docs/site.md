# The project site

The project site for `agentic-rollcall.andrewconnell.com` lives in [`site/`](../site/). It is its own npm package, separate from the action and the CLI: TypeScript, Vite, React, Tailwind CSS, Vitest and Playwright. It has a home page and three pages of prose. Each page is prerendered to static HTML at build time and hydrated in the browser, so the site reads fully without JavaScript. Nothing under `site/` is part of the action or cuts a release.

The template comes from the companion projects, [Zonekeeper](https://github.com/andrewconnell/zonekeeper) and [Purge or Keep](https://github.com/andrewconnell/purge-or-keep). Carry a fix to the template, not the content, to the other repos.

## Layout

| Path | What it is |
| --- | --- |
| `site/content/site.yml` | Metadata, links, the hero, the agent prompt, the report tour and the footer. Also the crawler policy of `robots.txt` (`contentSignal`), from which the build writes the `Content-Signal` and `Content-Usage` lines and the group for training crawlers, and the privacy note ([Analytics](#analytics)). |
| `site/content/sections/*.md` | The prose sections: `modes.md`, `how-it-works.md`, `features.md`, `quick-start.md`, `faq.md`. A missing file drops its section and its header link. `modes.md` and `faq.md` have no header link. |
| `site/content/pages/*.md` | The pages of prose: `about.md`, `contact.md` and `privacy.md`. The file name is the path. |
| `site/content/llms.txt` | The agent runbook, served at `/llms.txt` and as an Agent Skill ([The discovery files](#the-discovery-files)). |
| `site/content/images/` | Images, and the videos beside them, that the content names as `images/<file>`, copied to `dist/images/`. |
| `site/public/` | Files served as they are: `favicon.svg` and `social.png`. |
| `site/src/content/` | The typed content loader (`load.ts`), the section parser and the `SiteContent` types. |
| `site/src/components/` | One React component per section. No product text lives here. |
| `site/src/generate/` | The head tags (the analytics tags among them), JSON-LD, `index.md`, `robots.txt`, `sitemap.xml` and discovery file generators. |
| `site/src/lib/` | Browser code: the theme, copying, and the analytics event dispatcher (`analytics.ts`). |
| `site/tools/` | Node tooling: `prerender.mts`, `serve.mts`, `social-image.mts`, `report-tour.mts`, `test-visual.mts` and `build-analytics-test.mts`. |
| `site/test/` | Vitest tests. `facts.test.ts` checks the site's claims against this repository. |
| `site/e2e/` | Playwright specs and the visual baselines. |

## How the build works

`npm run build` in `site/` runs three steps:

1. `vite build` bundles the app into `site/dist/`. A Vite plugin in `vite.config.mts` runs the content loader and hands the result to the app as the `virtual:site-content` module, so the browser never parses YAML.
1. `vite build --ssr src/entry-server.tsx` builds the server renderer into `site/.build/ssr/`.
1. `node tools/prerender.mts` renders the app into `dist/index.html`, does the same for each file in `content/pages/` at `dist/<name>/index.html`, adds the head tags (canonical, Open Graph, Twitter card, the agent directive comment, the markdown and `llms.txt` links, JSON-LD) and the hidden agent links at the top of `<body>`, and writes `index.md`, `llms.txt`, `robots.txt`, `sitemap.xml` and the discovery files below.

### The discovery files

| File | What it is |
| --- | --- |
| `/.well-known/agent-skills/<name>/SKILL.md` | The runbook in `site/content/llms.txt`, under the name and description from `skill` in `site.yml` |
| `/.well-known/agent-skills/index.json` | The skills index, with the SHA-256 digest of the file above |
| `/.well-known/ai-catalog.json` | The AI catalog, which lists the skill. The head of the page links to it. |

`site-pages.yml` uploads files that start with a dot, or `/.well-known/` would not go live. The build fails when any other dot path is in `dist/`.

`index.md` is generated from the same content as the page, so the two cannot drift. The header version comes from the root `package.json` (`product.versionFrom` in `site.yml`); set `SITE_VERSION` to override it. The header's **Support** link points to `product.sponsorUrl`; remove that line to drop the link.

The build reads these environment variables, and the analytics ids in [Analytics](#analytics):

| Variable | Effect |
| --- | --- |
| `SITE_VERSION` | replaces the version from `product.versionFrom`, such as `v0.0.0` for the visual tests |
| `SITE_ANALYTICS` | `on` emits the analytics whose ids are set; anything else emits none ([Analytics](#analytics)) |
| `SITE_DIST` | builds into another folder than `dist/`; the analytics test build uses `.build/analytics-dist` |

## Edit the content

The loader validates everything and fails the build with the file and the path of the bad value: a missing field, a wrong type, an unknown key, an unknown icon, a missing image or an unknown placeholder.

- Strings in `site.yml`, the section files and `llms.txt` can use `{{url}}`, `{{repo}}`, `{{npm}}`, `{{marketplace}}` and `{{version}}`. Single braces, such as `{owner}` in a `gh` command, are left alone.
- Inline text accepts `code`, **bold** and `[links](https://example.com)`. `{rel=nofollow}` right after a link adds nofollow to it on the page. Nothing else is parsed, and no HTML is ever injected.
- A section file is YAML front matter (`title`, optional `navLabel` and `intro`) and a body. `modes.md`, `how-it-works.md` and `features.md` use `## Title` blocks with one paragraph each; a mode or a feature sets its icon with `{icon=shield}` after the title. `quick-start.md` uses `1.` list items, each one paragraph with an optional fenced code block indented four spaces. `faq.md` uses `## Question?` blocks with one paragraph each, and is the last section of the page.
- The JSON-LD has the steps of `quick-start.md` as a `HowTo` and the questions of `faq.md` as a `FAQPage`, so it says only what the page shows. An answer says only what the README or the docs say. Google shows no rich result for either on this site. They are for other search engines and for answer engines.
- A page in `content/pages/` is YAML front matter (`title`, `description` and `type`, a schema.org page type) and a body of `##` headings, paragraphs and `- ` lists. The build adds it to `sitemap.xml` and writes a markdown version beside it. Link it from `footer.links` in `site.yml` and from `llms.txt`; `site/test/pages.test.tsx` checks both. `{{privacyNote}}` is the footer note about analytics, or a sentence that says there are none in a build without them.
- Image widths and heights are read from the files. A light and dark pair must be the same size.
- After changing the product name, tagline or description, redraw the social card with `npm run social-image` and commit `public/social.png`. It is deterministic: the same inputs give the same bytes.

### The report tour

The homepage plays a video of each report, under two tabs. `reportTour.views` in `site.yml` names a still for each; a `.webm` and an `.mp4` of the same name must be beside it, or the build fails. The page shows the still alone with reduced motion or without JavaScript.

The same recording makes the two GIFs in `docs/images/` that `README.md` shows, and so the Marketplace listing: GitHub plays no video from a README.

Record them again after a change to the looks of a report, from the repo root:

```bash
gh run download <run id> --name agentic-rollcall --dir <folder>
npm --prefix site run report-tour -- <folder>
```

It needs macOS for the same emoji, ffmpeg, an authenticated `gh` (GitHub's markdown API renders the scorecard, so its text is sent there) and Playwright's Chromium (`npx playwright install chromium` in `site/`).

- Use a run whose site you may show. Do not commit the downloaded folder: it holds the scanners' text.
- The tours open only the table of all rules, which is in this project's own words. The recording leaves out the parts of `report.html` that quote the scanners: the open job, the warnings and the disagreements.

### The hero

The hero's copy chip shows either a shell command (`hero.installCommand`) or a workflow line (`hero.workflowLine`), not both. This site uses the workflow line.

## Run it

From `site/`:

```bash
npm ci
npm run dev         # the dev server, with the same head tags as the build
npm run build       # dist/
npm run preview     # serve dist/ at http://127.0.0.1:4173/
npm run typecheck
npm test            # Vitest
npm run test:coverage
```

## Browser and visual tests

`npm run test:visual` builds `dist/` with the version pinned to `v0.0.0` (so a release changes no screenshot), then runs the Playwright suite twice in parallel: natively on macOS and in the official `mcr.microsoft.com/playwright:v<version>-noble` container with Docker. The suite covers full-page screenshots on desktop (1280 × 720) and mobile (375 × 812) in both themes, the theme toggle and its stored pick, the pre-paint theme script, copy buttons, the agent tabs, anchor links, the skip link, focus outlines, horizontal overflow, the no-JavaScript page, hydration errors, the agent files, and an axe accessibility scan with no violations allowed.

The runner also builds the page with analytics on (`npm run build:analytics-test`: `SITE_ANALYTICS=on` and placeholder ids) into `.build/analytics-dist/`, which Playwright serves on a second port for `e2e/analytics.spec.ts` alone. That spec serves the page under its real host name, because the shared consent script runs nowhere else, and loads the live script from `www.andrewconnell.com`, so it needs a network. It answers the script's request for the visitor's state itself, replaces Ahrefs' `analytics.js` with a stub, and blocks everything else, so no test reports to an analytics account or the consent log. It covers a visitor who has not chosen, a yes and a no given here or on another site, the preferences link, the events, and a consent script that cannot load. No screenshot is taken from that build, so analytics never change a baseline.

| Script | Runs |
| --- | --- |
| `test:visual` | darwin and linux |
| `test:visual:darwin`, `test:visual:linux` | one platform |
| `test:visual:update`, `test:visual:darwin:update`, `test:visual:linux:update` | the same, rewriting the baselines |

The runner accepts `--no-build` and passes any other argument to `playwright test`, such as `-g "theme"` or `--update-snapshots=all`. Baselines live in `site/e2e/*.spec.ts-snapshots/` with a `-darwin` or `-linux` suffix; reports and results go to `site/.build/playwright/<platform>/`. A `--no-build` run must test a `dist/` built with `SITE_VERSION=v0.0.0`, or the header check fails, and needs `npm run build:analytics-test` run first, or the second server does not start.

To refresh the baselines after an intended visual change:

1. Run `npm run test:visual:update` in `site/`.
1. Look at the changed PNGs before you commit them.
1. Run `npm run test:visual` to confirm both platforms pass.

## How the site is served

```text
browser or agent -> Cloudflare -> shared Worker -> GitHub Pages
```

GitHub Pages holds the files, but it sends fixed response headers and ignores `Accept`. One Cloudflare Worker in front of all the `andrewconnell.com` project sites adds what is missing ([ADR 0020](adrs/0020-response-headers-come-from-a-shared-worker.md)). It is not in this repo, and a deploy of the site needs no Cloudflare token.

| Header | On | Value |
| --- | --- | --- |
| `Strict-Transport-Security`, `X-Content-Type-Options` | everything | one year; `nosniff`. Cloudflare sends these two for the whole domain. |
| `Content-Security-Policy-Report-Only` | pages | one policy for all the project sites, with a new nonce for each response. It becomes `Content-Security-Policy` once its reports are clean. |
| `X-Frame-Options` | pages | `DENY` |
| `Referrer-Policy` | pages and their markdown | `strict-origin-when-cross-origin` |
| `Link` | pages | the page's `index.md`, `/llms.txt` and the AI catalog |
| `Vary` | pages and their markdown | `Accept` |
| `Cache-Control` | everything | `private, no-cache` for HTML, `max-age=600` for other files |

A client that prefers `text/markdown` gets the page's `index.md` at the page's own address. A page without one gets HTML.

### What a change to the site must take into account

- **Response headers** belong in the shared Worker. Do not add a `_headers` file or a `<meta>` policy: GitHub Pages ignores the first, and the second adds a policy on top of the Worker's.
- **A new third-party host**, for a script, a style, an image, a font, a frame or a call, needs a change to the shared policy first. Once the policy is enforced, the browser blocks a host that it does not list.
- **An inline script** needs nothing. The Worker puts the nonce on every `<script>` in the page.
- **Each page needs an `index.md` beside it.** The build writes it.
- **The custom domain** stays set in this repository's Pages settings. The Worker reads the site from GitHub Pages under that name.
- **A local preview** sends none of these headers.

### When the site breaks

| Problem | What to do |
| --- | --- |
| A page has the wrong content | It is the site. Fix it here and deploy. |
| The console shows a blocked resource | It is the policy. Have the host added to it, or the policy set back to report-only. |
| A header or the markdown is wrong, or several project sites fail at once | It is the Worker. Have its last change reverted. |

To take the site off Cloudflare, the owner of the domain sets its DNS record back to DNS only. Visitors then reach GitHub Pages directly, without the headers.

> [!WARNING]
> Check GitHub's own certificate for the site first. Browsers that have visited refuse the site for a year without a valid one, and GitHub may not renew it while the record goes through Cloudflare. When it is no longer valid, leave the record as it is and have the Worker fixed or taken out of the path instead.

This shows the dates of GitHub's certificate. The name is the one that GitHub Pages answers for:

```bash
echo | openssl s_client -connect andrewconnell.github.io:443 \
  -servername agentic-rollcall.andrewconnell.com 2>/dev/null |
  openssl x509 -noout -subject -enddate
```

## CI, deploy and scans

The site is built to `site/dist/` and published to GitHub Pages. Visitors reach it at `https://agentic-rollcall.andrewconnell.com/` through Cloudflare ([How the site is served](#how-the-site-is-served)). None of its workflows is a required check, and none of them cuts a release: `release-please-config.json` excludes `site`.

### Workflows

| Workflow | Runs on | Jobs |
| --- | --- | --- |
| `test-site.yml` | pull requests and pushes to `main` that touch `site/` or a file the page quotes (the root `package.json`, `README.md`, `action.yml` and `examples/`), and by hand | `unit`: `npm ci`, `typecheck`, `test` and `build` in `site/`. `visual`: builds, runs `build:analytics-test`, then `npm run test:visual:linux -- --no-build` in the official Playwright container. |
| `site-pages.yml` | pushes to `main` that touch `site/`, the root `package.json` (a release changes the version the page shows) or the workflow, and by hand | `build`: the same unit gate, then builds with analytics and uploads `site/dist` as the Pages artifact. `deploy`: publishes it to the `github-pages` environment. `scan`: after a push, calls `site-scan-rollcall.yml` against the live site. |
| `site-scan-monthly.yml` | the 1st of each month, 14:17 UTC, and by hand | `scanners` and `rollcall`: call the two workflows below at the same time. |
| `site-scan-scanners.yml` | by hand (input `url`), and from `site-scan-monthly.yml` | `scan`: runs this repo's own action against the site with the three scanners ([Agent scans](#agent-scans)). |
| `site-scan-rollcall.yml` | by hand (inputs `url` and `profile`), from `site-scan-monthly.yml`, and from `site-pages.yml` after a push deploys the site | `scan`: the same with Rollcall's own scanner. |

`test-site.yml` is path-filtered, so it is not a required check: a required check that never reports leaves every other pull request pending. `site-pages.yml` runs the unit gate again before it deploys. The facts test compares the page with the README, `action.yml` and the example workflow, so a change to any of them can fail it.

### Pages deploy

- Only the `deploy` job writes. It gets `pages: write` and `id-token: write`, and every other job keeps the workflow's `contents: read`.
- The `build` job installs without a dependency cache, so a poisoned cache cannot ship in the site.
- The `pages` concurrency group runs one deployment at a time and never cancels one in progress.
- The custom domain is a repository Pages setting, so `site/dist` carries no `CNAME` file. The one-time Pages setup is in [`build-code-release.md`](build-code-release.md#repository-settings-one-time-bootstrap).

### Visual baselines

Baselines live beside their specs as `site/e2e/*.spec.ts-snapshots/*-linux.png` and `*-darwin.png`. CI checks only the linux ones. `test:visual:linux` runs Playwright in `mcr.microsoft.com/playwright:v<version>-noble`, the same image a laptop uses, so local and CI linux baselines agree. On a failure, the `playwright-linux` artifact holds the report and diffs from `site/.build/playwright/linux/`.

To refresh the linux baselines without Docker:

1. Run **Test site** from the Actions tab on your branch, with `update_snapshots` ticked.
1. Download the `visual-baselines-linux` artifact. It holds only the baselines whose bytes changed, with their repo paths.
1. Unpack it over the repo root, review the diff, and commit it.

The run uses `--update-snapshots=all`, which also rewrites baselines carrying sub-threshold drift, so review every file before committing. The workflow never commits.

### Agent scans

Both scan workflows run the action from the checked-out commit (`uses: ./`), so the site also tries out the action before a release. Rollcall's own scanner also runs after each push that deploys the site, as the last job of `site-pages.yml`.

| Workflow | Judged by | Where the site's URL goes | Artifacts |
| --- | --- | --- | --- |
| `site-scan-scanners.yml` | the three scanners | the two hosted scanners | `agentic-rollcall-three-scanners`, `report-three-scanners.html` |
| `site-scan-rollcall.yml` | Rollcall's own scanner, with the `content` profile unless `profile` names others | no scanning service | `agentic-rollcall-own-scanner`, `report-own-scanner.html` |

afdocs reads every page in the sitemap. The workflow lists the pages just before the scan, and the job fails when it cannot. Otherwise afdocs would pick a random sample, which could pass for a full audit. A run by hand for another URL uses the sample.

The scorecard goes to the job summary. The first artifact holds the report files, and the second is the readable report on its own, to open in a browser. Their names differ because the monthly run holds both.

A failing rule is a finding in the report, not a failed run: the step sets no `fail-on`. The job first waits a few minutes for the site to answer over HTTPS. If it never does, the run shows a warning and scans nothing, because the report would list failures that are not real. To scan from a laptop:

```bash
node dist/cli.js scan https://agentic-rollcall.andrewconnell.com/
node dist/cli.js scan https://agentic-rollcall.andrewconnell.com/ --scanners rollcall --profile content
```

## Analytics

The deployed page uses the same analytics systems as `andrewconnell.com`, under the same rules:

| System | Follows the cookie choice | How the page loads it | Repository variable |
| --- | --- | --- | --- |
| Ahrefs Web Analytics | no, it stores nothing on the device | its tag in the static HTML | `AHREFS_ANALYTICS_ID` |
| Cloudflare Web Analytics | no, it stores nothing on the device | its tag in the static HTML | `CLOUDFLARE_WEB_ANALYTICS_TOKEN` |
| Google Analytics 4 | yes | the shared consent script | `GOOGLE_ANALYTICS_ID` |
| Microsoft Clarity | yes | the shared consent script | `MICROSOFT_CLARITY_ID` |
| Application Insights | only for its cookies; errors and events are sent either way | the shared consent script | `AZURE_APPINSIGHTS_CONNECTION_STRING` |

`data-no-link-click` on the Ahrefs tag turns off that script's own link tracking, which sends the address of every link a visitor clicks. Keep it, so that Ahrefs gets only the [events](#events) below.

### Consent

One script, `https://www.andrewconnell.com/shared/v1/consent.js`, handles consent (ADR [0010](adrs/0010-the-site-uses-the-shared-consent-script.md)). It shows the banner and the preferences, and loads Google Analytics 4, Clarity and Application Insights to match the visitor's choice. A choice made on any `andrewconnell.com` site counts on all of them.

- Analytics are on until the visitor says no. Before a choice, in every region, Google Analytics 4 and Clarity run and Application Insights sets its cookies, also while the banner shows.
- Visitors in the EU, EEA or UK, or whose region is unknown, see the banner until they choose. Elsewhere, the footer's Cookie Preferences link offers the same choice.
- A no turns Google Analytics 4 and Clarity off at once, and from the next page load they do not load and Application Insights sets no cookies.
- A reader signed in to `andrewconnell.com` whose account holds a newer yes than this device's no is asked again, in any region.
- The script runs only on `andrewconnell.com` sites it lists, so it does nothing in a local preview.
- When it cannot load, the systems it runs stay off, and the rest of the page is unaffected.

The footer note is `analytics.privacyNote` in `site.yml`; a blank line there starts its line of links. The script opens the preferences in place only for a link to exactly `https://www.andrewconnell.com/#cookie-preferences`.

### When the page carries analytics

Only a build with `SITE_ANALYTICS=on` and at least one id emits anything, and each unset id leaves its system off. The placeholder `REPLACE_THIS` counts as unset. `site-pages.yml` is the only build that sets them, and only in `andrewconnell/agentic-rollcall`, so a fork reports nothing. A local build, `npm run dev`, the unit tests and the visual baselines carry no analytics.

The ids are public, since they ship in the page, but they stay out of the repository. A malformed one fails the deploy with the variable's name. The loader checks the `analytics` block of `site.yml` on every build. The footer note, and the same text at the end of `index.md`, appear only when analytics are on.

To turn a system off, delete its variable and run **Deploy site to Pages** by hand:

```bash
gh variable delete MICROSOFT_CLARITY_ID
gh workflow run site-pages.yml
```

### Events

Every event goes through `trackEvent(name, props)` in `site/src/lib/analytics.ts`, which sends it to Ahrefs as `AhrefsAnalytics.sendEvent(name, { props })`, and to the consent script by pushing `[name, props]` onto `window.acSiteEvents`. The script passes it to Application Insights always, and to Google Analytics 4 and Clarity only while analytics are allowed. Google Analytics 4 shows the names with `_` in place of `/`, and Clarity gets the name alone. `trackEvent` never throws, and with no sink configured it does nothing. Ahrefs drops events sent before its script loads; the consent script's wait in the array. Properties are fixed values the code chooses, never text a visitor typed.

| Event | Properties | When |
| --- | --- | --- |
| `site/copy_workflow_line` | none | the `uses:` line copies from the hero |
| `site/copy_install_command` | none | an install command copies from the hero; this site has none |
| `site/copy_agent_prompt` | none | the agent prompt copies, from the hero's Agent tab or the quick start card |
| `site/open_llms_txt` | none | a click on any link to this site's `llms.txt` |
| `site/outbound_click` | `host` (`github.com`, `www.npmjs.com`), `target` (`github`, `marketplace`, `npm`) | a click on a link to GitHub, the Marketplace or npm (this site links only GitHub); other outbound links send nothing |
| `site/theme_toggle` | `theme` (`light`, `dark`), the theme picked | the header theme toggle |

A copy sends its event only when the copy worked. One delegated listener catches link clicks, primary and middle clicks both.

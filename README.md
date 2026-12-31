# Rollcall for Agent Readiness

[![@andrewconnell/agentic-rollcall on npm](https://img.shields.io/npm/v/@andrewconnell/agentic-rollcall?logo=npm&label=agentic%2Drollcall&color=0E1F43)](https://www.npmjs.com/package/@andrewconnell/agentic-rollcall)

`agentic-rollcall` is a GitHub Action and CLI that checks how ready a site is for AI agents and writes one report: JSON, a markdown scorecard, an HTML page, a list of failing pages and an SVG badge. It is for site owners who want one list of what to fix.

It works in one of two modes, which the [`scanners`](#inputs) input selects:

| Mode | `scanners` | Who judges the site |
| --- | --- | --- |
| Aggregate mode, the default | One or more of `isitagentready`, `isagentready` and `afdocs` | Three scanners that others make. A [rule catalog](docs/catalog.md) puts the checks that mean the same thing in one row, with each scanner's verdict beside it. Rollcall adds no verdict of its own. |
| [Own mode](#own-mode-preview), a preview | `rollcall` | Rollcall's own scanner, which runs where the action or CLI runs |

Project site: [agentic-rollcall.andrewconnell.com](https://agentic-rollcall.andrewconnell.com/). The action is also on the [GitHub Marketplace](https://github.com/marketplace/actions/rollcall-for-agent-readiness).

## What the report looks like

One scan of the project site, shown both ways. These recordings leave out the parts that quote the scanners.

The scorecard in the GitHub job summary:

![A scroll through the scorecard in a GitHub job summary: the count of rules by verdict, the result of each scanner, the "Fix first" table of jobs, and the table of all rules with each scanner's verdict](docs/images/report-job-summary.gif)

The HTML report, `report.html`:

![A scroll through the HTML report: a bar of the rules by verdict, a card for each scanner, the jobs to fix first, and the rules by category](docs/images/report-html.gif)

## Quick start

As a step in a GitHub Actions job:

```yaml
- uses: andrewconnell/agentic-rollcall@<commit-sha> # vX.Y.Z
  with:
    urls: https://example.com
```

Replace `<commit-sha>` with the full commit SHA of a [release](https://github.com/andrewconnell/agentic-rollcall/releases), and `vX.Y.Z` with its version. The scorecard appears in the job summary. No secrets and no checkout are needed.

As a CLI, from [npm](https://www.npmjs.com/package/@andrewconnell/agentic-rollcall), with Node.js 24.2 or later:

```bash
npx @andrewconnell/agentic-rollcall scan https://example.com
```

The CLI prints the top of the scorecard and writes the report files to `agentic-rollcall/`. `npx @andrewconnell/agentic-rollcall --help` lists the options.

| Exit code | Meaning |
| --- | --- |
| `0` | The scan ran |
| `1` | A rule that is not [accepted](#accept-a-failure-you-chose) fails and `--fail-on fail` is set, or the run hit an unexpected error |
| `2` | The command line or an input is wrong, such as a `config`, `afdocs-config` or `accept-file` that cannot be read. Nothing was scanned. |

A complete workflow that scans weekly and keeps the report: [`examples/weekly-scan.yml`](examples/weekly-scan.yml).

## Where your URLs are sent

> [!WARNING]
> With the default `scanners`, a scan sends your URLs to two third-party services that others run. `isagentready.com` keeps public rankings, so scanning a site there may list it publicly. Scan only sites you own or have a legitimate reason to scan. Do not scan a URL that carries a secret, such as a token in its query string.

| Scanner | What leaves your runner or machine |
| --- | --- |
| `isitagentready` | Each URL in `urls` goes to `isitagentready.com` |
| `isagentready` | The first URL goes to `isagentready.com`, which scans that site |
| `afdocs` | No URL is sent to a scanning service. It runs where the action or CLI runs and fetches the pages itself. |
| `rollcall` | No URL is sent to a scanning service. It runs where the action or CLI runs. It requests the pages and files of your site, and addresses that they name, also on other hosts. It can also ask a few operations of your API and send a few `POST` requests to your MCP servers. [Requests](#requests) says everything that it sends and how to stop it. |

To keep a scan local, set `scanners: afdocs` or `scanners: rollcall`. The run log names each scanning service that receives a URL, and what it is sent. For `rollcall`, it names the site only, not the other hosts that its pages, files and redirects name.

## Inputs

| Input | Default | Meaning |
| --- | --- | --- |
| `urls` | empty | URLs to scan, separated by newlines or commas. The first is the primary URL. See [URL rules](#url-rules). |
| `scanners` | `isitagentready,isagentready,afdocs` | Scanners to run, separated by commas: `isitagentready`, `isagentready`, `afdocs` and `rollcall`. `rollcall` is meant to run alone. See [Own mode](#own-mode-preview). |
| `fail-on` | `none` | `none` only reports. `fail` fails the step when a rule that is not accepted fails. |
| `output-dir` | `agentic-rollcall` | Folder the report files are written to, relative to the working directory |
| `afdocs-config` | empty | Path of an [afdocs config file](#choose-the-pages-afdocs-reads). The job must check out or create the file. |
| `accept-file` | empty | Path of a YAML file of [rules that fail on purpose](#accept-a-failure-you-chose). The job must check out or create the file. |
| `config` | empty | Path of the [config file of the `rollcall` scanner](#the-config-file). The job must check out or create the file. Needs `rollcall` among the `scanners`. |
| `profile` | empty | [Kinds of site](#profiles) the `rollcall` scanner judges: `content`, `docs`, `ecommerce`, `app` or `all`, separated by commas. Needs `rollcall` among the `scanners`. Empty takes the config file's, else `all`. |

The CLI takes the URLs as arguments, and each other input as an option of the same name, such as `--fail-on`. `--quiet` stops it printing the top of the scorecard.

### URL rules

- At least one URL and at most 10. With `scanners: rollcall` alone, the limit is `max-pages` of the [config file](#the-config-file) instead, with a default of 200. `urls` can then be empty when the file gives `site`. URLs past `max-pages` are not scanned. The run log and the report say how many.
- Duplicates that differ only in the fragment, a trailing slash or the case of the host count once.
- All URLs share one host. When `rollcall` is among the `scanners`, also beside others, all URLs share one origin: the `site` of the config file, or the origin of the first URL.
- `http` or `https` only.
- No user name or password in a URL.
- A private or local address, such as `localhost` or `192.168.0.1`, is accepted only when every scanner in `scanners` runs locally: `afdocs`, `rollcall` or both. The check reads the host as written and does not resolve names.

### What each scanner judges

| Scanner | Judges | The score or level it reports |
| --- | --- | --- |
| `isitagentready` | Each URL in `urls`, one request per URL | The level of the first URL |
| `isagentready` | The site of the first URL, once | A score and grade for the site |
| `afdocs` | Its own list of pages for the site of the first URL | A score and grade for those pages |
| `rollcall` | The site, and the [pages you choose](#choose-the-pages) | None |

The result of an afdocs check is afdocs' own verdict, not the worst of its pages. afdocs passes some checks on a threshold, so a rule can pass while some pages fail. `isitagentready` gives one answer per URL and no verdict for the site, so its result is the worst of those answers.

### Choose the pages afdocs reads

afdocs does not scan the `urls` list. Without a config file, it takes a random sample of the site's pages, so its results can differ from run to run. To fix the pages, give `afdocs-config` a file such as [`examples/afdocs-config.yml`](examples/afdocs-config.yml):

| Key | Meaning |
| --- | --- |
| `url` | The site afdocs starts from, in place of the first URL |
| `pages` | The pages to test, each a URL or a `url` with a `tag` |
| `options` | afdocs options, passed through |
| `checks` | The only afdocs checks to run |
| `skipChecks` | afdocs checks to skip |

Any other key is ignored, and the run log names it.

The file is checked before any URL is sent, also when `afdocs` is not among the `scanners`. A file that is missing, is not YAML or gives a key the wrong shape stops the run: the step fails, and the CLI exits `2`. afdocs itself judges the rest when it runs: a check id it does not know in `checks` or `skipChecks`, an invalid `url` and the values under `options`. When it rejects one, it shows as unavailable. With `scanners: afdocs`, such a config gives a green run with nothing judged, so check the scanner's line in the scorecard for `unavailable`.

Tags are optional. With them, the scorecard also shows afdocs' score for each tag. Tag every page or none: when any page has a tag, the failing-page lists and page counts for afdocs cover the tagged pages only.

## Own mode (preview)

> [!IMPORTANT]
> Own mode is a preview. Each rule that needs no browser and no hosted service has a check, in every [profile](#profiles). The [rules that need a browser](docs/catalog.md#rules-without-a-check), which are in the `ecommerce` and `app` profiles, have none yet. The report lists each rule that no check judged under **Not checked**. A report without failures therefore does not mean that the site passes every rule.

With `scanners: rollcall`, Rollcall judges the site itself and needs no hosted scanner. Each verdict comes from one check for one rule. The rules are in [`catalog/rules.json`](catalog/rules.json), and the checks are in [`src/rules/`](src/rules/), each in a file with the id of its rule. Those two places are the source of truth for what a check requires. This README lists no thresholds of checks. For those, and for how a check recognizes what it judges, read the `judging` field of the rule and its check. A report shows that text under the goal of a rule that fails or warns, as "How Rollcall judges it".

Own mode replaces the other three scanners in a run:

```bash
npx @andrewconnell/agentic-rollcall scan https://example.com --scanners rollcall --profile content
```

With a config file, the action needs a checkout step before it:

```yaml
- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
  with:
    persist-credentials: false
- uses: andrewconnell/agentic-rollcall@<commit-sha> # vX.Y.Z
  with:
    scanners: rollcall
    config: rollcall.yml
```

### The config file

Give the file to the action as `config`, or to the CLI as `--config`. A copy to start from: [`examples/rollcall.yml`](examples/rollcall.yml). Every key is optional, but an empty file is an input error.

| Key | Default | Meaning |
| --- | --- | --- |
| `site` | The origin of the first URL in `urls` | The origin to judge, such as `https://example.com`, without a path. Required when the file has `pages` or `urls` is empty. |
| `profiles` | `all` | A list of [kinds of site](#profiles) |
| `dns` | The host of `site` | A list of the host names whose DNS records `dns-aid` looks at, such as `example.com`. It looks at the first 5. For each host that starts with `www.`, whether it is configured or the default, the check also looks without it. An entry that is no host name is an input error. |
| `pages.list` | empty | A list of pages, each a URL on `site` or a path |
| `pages.sitemap.url` | none | The URL or path of a sitemap. It can be on another origin. Required in `pages.sitemap`. |
| `pages.sitemap.include` | Every page | A list of [patterns](#patterns). A page is kept when at least one matches. |
| `pages.sitemap.exclude` | empty | A list of patterns. A page is left out when one matches, also when `include` matches. |
| `pages.sitemap.sample` | Every match | How many of the matching pages to take |
| `max-pages` | `200` | The most pages that one run scans, from `urls` too. The run takes `urls` or `pages.list` first, then the pages of the sitemap, in the order of the sitemap or of the `sample`. It does not scan the rest, and the run log and the report say how many there are. |
| `exclude` | empty | A list of [rules to leave out](#exclude-a-rule), each with a `rule` and a `reason` |

A mistake in the file stops the run before any request: the action fails the step, and the CLI exits `2`. Examples are an unknown key, profile or rule, a page that is not on `site`, and a regular expression that is not valid. `config` or `profile` without `rollcall` among the `scanners` is also an input error.

### Profiles

A profile is a kind of site: `content`, `docs`, `ecommerce` or `app`. A run judges the rules that every site needs (`base` in the catalog) and the rules of each profile you pick. `all` picks every rule and is the default. Rollcall does not guess the kind of site, so pick the profiles that fit yours.

The `profile` input takes the place of `profiles` in the config file. A rule outside the profiles is not run and is in no count. The scorecard names the profiles and says how many rules they left out.

#### Rules about agent payments

The `ecommerce` profile has the rules about agent payments. Rollcall recognizes a store only from two signs together, on the home page and the pages of the run:

- A product for sale, in structured data with an offer or in product meta tags with a price. A page whose structured data names software or a service does not count.
- A cart or basket link or form, or an add-to-cart button in a form, on the site's own host. A link to a checkout, a cart of another site and a cart on a subdomain do not count.

The `judging` field of `acp` in [`catalog/rules.json`](catalog/rules.json) has the exact rule. To have your store recognized, include a product page in the pages of the run. A store that does not want a protocol [excludes](#exclude-a-rule) its rule.

| Rule | Fails when | Does not fail |
| --- | --- | --- |
| `acp`, `ucp` | A store has a file at the well-known address that is broken JSON | An incomplete file warns. So does a store without the file, because a store need not support the protocol. A site that is not a store and has no file that can be read is skipped. |
| `ap2` | A store has an agent card whose AP2 declarations all have roles that are not a list with a role, and its UCP profile does not declare AP2 | A site that is not a store gets a warning for such a card. So does a store whose card does not declare AP2, because a store need not support it. A site without a card, and a site that is not a store and does not declare AP2, are skipped. |
| `mpp` | A `402` answer asks for payment by MPP, and `/openapi.json` states no MPP terms | Incomplete terms or an unreadable document warn. A site that does not charge, or charges by another protocol only, is skipped. |
| `x402` | Never | Incomplete terms warn. So does a `402` answer without known terms. A site that asks for no payment, or charges by MPP, is skipped. |
| `agent-checkout` | Never | A store that shows no way for an agent to pay gets a warning. A site that is not a store and shows no way is skipped. |

### Choose the pages

| Given | Pages that are scanned |
| --- | --- |
| `urls` | Those URLs. They take the place of `pages` in the config file. |
| `pages` in the config file, without `urls` | `pages.list`, then the pages of `pages.sitemap`, each page once |
| Neither | The home page of `site` |

One config file can therefore serve two scans: a scheduled scan of the whole site, and a scan of the pages that a change touched. The second gives those pages as `urls`.

`sample` takes pages from each first path segment in turn, such as `/blog` and `/docs`, so that a large section does not crowd out a small one. It takes the same pages on every run while the sitemap does not change.

A sitemap index is followed to a depth of 2 and to 50 sitemaps. Entries on another origin than `site` are ignored. In these cases the scanner is unavailable, with the reason in the report, and nothing is judged:

- A sitemap does not answer `200`, or its address ends in `.gz`.
- A sitemap is larger than 5 MB, or lists no page.
- An index passes the limits above.
- There is no `pages.list`, and the sitemap has no page on `site` or no page that matches the patterns.

### Patterns

A pattern in `include` or `exclude` is compared with the path of a URL, without the query string. The path is percent-encoded, so write a space or a non-ASCII character in its encoded form, such as `/caf%C3%A9/**`.

| Pattern | Meaning |
| --- | --- |
| `/blog/*` | A wildcard pattern, which must match the whole path. `*` matches any text inside one path segment. |
| `/blog/**` | `**` matches any text, also across segments. |
| `/^\/docs\/v[0-9]+\//` | An entry between slashes is a regular expression, which can match any part of the path. |

> [!NOTE]
> `/blog/` starts and ends with a slash, so it is the regular expression `blog`. To match a section, write `/blog/**`.

### Exclude a rule

An exclusion takes a rule out of the run. An [accept file](#accept-a-failure-you-chose) also works in own mode, and does something else:

| | `exclude` in the config file | `accept-file` |
| --- | --- | --- |
| Use it when | The rule does not apply to the site | The rule applies, and the site fails it on purpose |
| The check runs | no | yes |
| In the report | Under **Excluded**, with your reason | Under **Accepted**, with your reason and what the check found |
| In the counts | In none. The `excluded` output has the number. | In `accepted` only |
| Can end by itself | no | yes, with a [`pin`](#pin-a-message), when the message changes |

To stop a kind of request, such as every `POST`, exclude [all the rules that send it](#stop-a-kind-of-request).

A rule that the profiles already leave out needs no exclusion. The scorecard lists such an exclusion under **Not needed this run:**.

### What can be checked where

The `reach` of a rule in the catalog says where its check can run:

| `reach` | A public site | A private or local address | Reason under **Not checked** |
| --- | --- | --- | --- |
| `local` | Checked | Checked | |
| `public` | Checked | Not checked | needs the public site |
| `browser` | Not checked | Not checked | needs a browser |
| `hosted` | Not checked | Not checked | needs a hosted service |

A rule that could be checked but has no check yet has the reason `not checked yet`. A rule that is only for sites with an API, an MCP server or an OAuth server is skipped when the site shows no sign of one.

- **Not checked** means that no check ran for the rule. It is no failure, it is in no count, and the `not-checked` output has the number.
- **Could not be checked** means that a check ran and got no answer to judge. Causes include a timeout, a rate limit (status `429`) and a server error (a status of `500` or above). Its status is `error`, which never fails a run. A rule with no other result counts as `skip`. A page that could not be checked is listed with the pages to fix, with the reason.

### How pages are judged

The `judges` field of a rule says whether its check gives one answer for the site or one for each page. A rule that judges pages fails when any page fails. Its result shows the failing pages out of the pages scanned, and says how many pages could not be checked.

These pages are not judged:

| The page | Status |
| --- | --- |
| Redirects to another origin | `skip` |
| Is not served as `text/html` | `skip` |
| Answers with status 400 or above | `error` |
| Is larger than 5 MB | `error` |
| Cannot be fetched | `error` |

A few checks judge the answer of such a page all the same, because it is what their rule is about. None of them judges an answer with status `429` or with a status of `500` or above.

| Check | Also judges |
| --- | --- |
| `no-login-wall` | A `401`, a `403` and a redirect to another origin |
| `redirects-are-simple` | A redirect to another origin |
| `html-download-size` | A page of the site that is larger than 5 MB |
| `markdown-size`, `markdown-code-fences`, `markdown-links-portable`, `markdown-complete`, `llms-txt-pointer-markdown` | A page of the site that is a markdown file, such as `/about.md` in your list of pages |

The rules about dates and authors judge only an editorial page, which is a page that is clearly one article. Its structured data has one article as the main entity, or its metadata marks an article and its one `<article>` element has a date or a byline. The home page and a list of articles are not editorial pages. A page that only its metadata marks as an article can give a warning, but never fails. The `judging` field of these rules in [`catalog/rules.json`](catalog/rules.json) says more.

Some checks give a warning where you might expect a failure, because a failure on a guess can stop your workflow without cause:

| Check | Why it holds back |
| --- | --- |
| `markdown-parity` | It compares two renderings of a page, HTML and markdown, which never match word for word. It fails only when the markdown is a stub, with next to nothing of the page's text. |
| `llms-txt-coverage` | No standard says which pages a site must name. It fails only when most of the pages that are documentation beyond doubt by their address are missing. |
| `sdk-or-cli` | No list of install commands is complete, and the check reads a limited number of pages. It never fails. |
| `structured-data-linked`, `html-download-size` | They never fail. |

Another scheme or host is another origin: `http://example.com`, `https://example.com` and `https://www.example.com` are three. Give the address that your site redirects to.

When no page could be judged, the run log and the reports say so, with the reason for the first page.

### Requests

This is everything that the own scanner sends. [Stop a kind of request](#stop-a-kind-of-request) says which rules to exclude when you do not want some of it.

| Kind | Method | Sent to | Most in one run |
| --- | --- | --- | --- |
| [Pages and files](#pages-and-files) | `GET` | Your site, and addresses that its pages and files name, also on other hosts | Grows with your pages |
| [Operations of your API](#operations-of-your-api) | `GET` | The exact origin of your site | 5, and 5 more for those that your API describes as paid |
| [MCP servers](#mcp-servers) | `POST`, and a few `GET` | The MCP servers that your site names, also on other hosts | 15 `POST` |
| [Sign-in metadata](#sign-in-metadata) | `GET` | Your site, and at most 3 other hosts | 40 |
| [A question and a search](#a-question-and-a-search) | `GET` | Your site | 1 of each |
| [DNS questions](#dns-questions) | DNS | The resolver of the machine that runs the scan | 161, for the first 5 hosts in `dns`, and one for each host that is asked |

No request carries credentials, a cookie or a payment. No form is submitted, and no tool is called. The scanner does not obey `robots.txt`, because you scan your own site and some checks judge that file. The `User-Agent` is `agentic-rollcall/<version>` with the address of the project site, except in one request of `bot-http-access`.

These limits hold for every `GET` and `POST`:

| Limit | Value |
| --- | --- |
| Requests at the same time | 4 |
| Pause between requests to one host | 100 ms |
| Time for one request | 20 seconds. For a page of the run, its redirects are included. |
| Redirects for one request | 10 for a page of the run, 5 for [another page or file](#redirects), and fewer or none where a section below says so |
| Size of one response | 5 MB. The rest is not read. Of a web page in place of a markdown version, only the first 64 KB are kept. |
| Time for the whole scan | 30 minutes, then the scanner is unavailable |

Checks share answers, so a `GET` for the same address with the same headers is sent once in a run. There are two exceptions. `no-bot-interference` repeats requests on purpose. An address that was asked for its status only is asked again when another rule needs its content.

#### Private addresses

When your site is public, the scanner asks no private or local address that a page, a file or a redirect names. It looks at the host in two ways:

- **As it is written.** Examples are `http://localhost:3000` and `http://169.254.169.254`. A name without a dot is private too, and so is one with an ending that only private networks use: `.localhost`, `.local`, `.internal`, `.svc`, `.lan`, `.localdomain`, `.home`, `.home.arpa`, `.corp`, `.intranet`, `.consul`, `.docker` or `.private`.
- **By where its name leads.** The scanner resolves each host name once in a run, before the first request to it. When one of the addresses is private, the host is not asked. This holds for your own host too: when your public name leads to a private address on the machine that runs the scan, the pages give errors with this reason. A name that cannot be resolved is not asked either, except that of your site, with or without `www.`. On a machine that reaches the web through a proxy and cannot resolve names, only your site is asked.

The reason in the report then says that the address is private or not public, or that the name could not be resolved. A rule never fails for it. The one exception to all of this is the host and port of `pages.sitemap.url` in your config file. A scan of a private or local site has no such limit.

> [!WARNING]
> This is not a defense against a hostile DNS server. A name can lead to another address when the request is sent than when the scanner looked. When the machine that runs the scan can reach private services, scan only sites that you trust.

#### Pages and files

Each page of the run gets one `GET`, and so do the well-known files that the rules name, such as `/robots.txt`, `/llms.txt` or `/openapi.json`. The scanner also tries usual addresses of pages, such as `/about`, `/pricing` and `/docs`, and asks for a few addresses that do not exist, to tell a real answer from one that the site gives for every address.

With the `content`, `docs` or `all` profile, a run makes up to 5 more requests for each page to find its markdown version. These ask for the page with an `Accept: text/markdown` header, and for addresses derived from its own, such as `/about.md`. One can ask for the markdown address that the page links to on the site. With `docs` or `all`, up to 6 more follow links of the markdown version that are on the site. A run of 200 pages can therefore make up to 1,200 requests for its pages with the `content` profile, and up to 2,400 with `docs` or `all`. A redirect adds a request.

The other requests are for the whole site. Each has a fixed limit, which the `judging` field of its rule or its check states. These go further than the usual files of your site:

| Rule | What it requests |
| --- | --- |
| `bot-http-access` | The home page as `GPTBot`, to see whether the site turns AI crawlers away. The request does not come from an address of the crawler, so a site that admits only the verified crawler fails. |
| `no-bot-interference` | Pages of the run again, up to 10 requests, one after another. It stops when the site turns them away. |
| `llms-txt-links-resolve` | The links in `llms.txt`, also on other hosts, for their status only |
| `sitemap`, `llms-txt-coverage` | The sitemaps that `robots.txt` names, also on other hosts |
| `developer-docs-linked` | Links of the home page to documentation, on your site or another host of your domain, such as `docs.example.com` |
| `https` | The `http` address of the home page, to see whether it leads to `https` |
| `agent-skills-index` | A few skills that the skills index names, also on other hosts, for their status only |
| `pricing-page`, `ai-catalog`, `a2a-agent-card` | The pricing page that the home page links to, the AI catalog that it names, and agent cards that the catalog names, also on other hosts |
| The rules about APIs, MCP servers and sign-in | The descriptions of your API and the MCP server cards that your files name, also on other hosts |

##### Redirects

A page of the run is asked as a browser asks it: the scanner follows up to 10 redirects, also to another host. For every other page or file, it judges each address before it asks it, the first one and those of up to 5 redirects:

- The address is not [private](#private-addresses) and holds no user name or password.
- The [word test](#the-word-test) does not hold it back.
- When nothing on your site names the first address, such as `/robots.txt` or `/pricing`, a redirect to another domain is not followed. A redirect to `www.` or another subdomain is.

An address that does not qualify is not asked, and the file counts as not read. The rule is then skipped or warns, with the reason. It never fails for that.

#### Operations of your API

Two groups of rules ask your live API. Each request is a `GET` without a body, and its redirect is not followed. In one run they send at most:

| Requests | To | For the rules |
| --- | --- | --- |
| 3 | The first operations of your OpenAPI document that qualify | `openapi-works`, `api-rate-limits`, `cors-policy` |
| 1 | `/rollcall-missing-page-check-7f3a9c` below the address of the API, which does not exist | `api-errors`, `api-rate-limits`, `cors-policy` |
| 1 | One of the addresses above again, with the header `Origin: https://rollcall.example` | `cors-policy` |
| 5 | Operations that `/openapi.json` describes as paid, by `x-payment-info` or a `402` response. A server that charges answers `402`. | `x402`, `mpp`, `agent-checkout` |

An operation qualifies only when all of these hold:

- It is a `GET`, its path has no template such as `{id}`, and it has no required parameter.
- It is on the exact origin of your site: the same scheme, host and port. An API on `api.example.com` is not asked in a scan of `www.example.com`.
- The [word test](#the-word-test) does not hold it back.
- Outside the paid group: the document does not describe it as paid, asks for no sign-in and no request body, does not mark it as deprecated, and states a success response. All its servers are on that origin, and every part of its description can be read.
- In the paid group: it is not under an API address that your ACP or UCP file names, and neither file is there but unreadable.

So only the last three rules ask an operation that is described as paid. A document that names no server stands for the host that it was read from. When that is not your site, no operation is asked. A rule that only other operations could decide is skipped, and the report says why.

#### The word test

An address is not asked when it holds a word of buying, paying, subscribing, signing in or changing something, such as `cart`, `order`, `add` or `cancel`. The words are English and from several other European languages. Most also match within a longer word, such as `/address`. An address with a query, a path template or a character outside ASCII is not asked either.

| Asked only after this test, also after a redirect | What is read for the words |
| --- | --- |
| Operations of your API | The address, the `operationId` and the `summary` |
| MCP servers | The address |
| Files that your site names: AI catalog, MCP server cards, agent cards, API descriptions, skills, sitemaps and linked `llms` files | The address with its query, which is allowed. When the file has a usual name of its kind, such as `openapi.json` or `SKILL.md`, only the query is read. |
| Files at usual addresses, and the question and the search | The same, for the address of a redirect. The first address is the scanner's own. |
| Pages that a link leads to, and pages at usual addresses | Each part of the address, for fewer words and only on their own: `/logout` and `/cart/add` are held back, `/docs/add-a-user` is not |
| The text file that `agent_auth.skill` names in OAuth metadata | The folder of the address |

The pages of the run are not put to this test, as you chose them. Sign-in metadata has a [stricter rule](#sign-in-metadata).

> [!IMPORTANT]
> The word test is a precaution and not a guarantee. If a `GET` of your API changes something or costs money, [exclude the rules](#stop-a-kind-of-request) that ask your API.

#### MCP servers

This is the only `POST` that the scanner sends. It opens a connection as an MCP client does and asks for the list of tools:

| Message | Sent |
| --- | --- |
| `server/discover` | First, to every server |
| `tools/list` | Next to a server of the current revision of the protocol, or last to an older one |
| `initialize`, then `notifications/initialized` | To a server that does not answer the first message as the current revision has it |

- At most 3 servers are asked, with at most 4 messages each. One redirect for each server adds a `POST`, so a run sends at most 15.
- The bodies are fixed, except for the version of Rollcall. Nothing that your site says becomes a part of them.
- A redirect is followed once, when it is a `307` or `308` on the same origin and to an address that may be asked.
- A server can also get a `GET`: before the messages when only a link names it, or after them to recognize the retired SSE transport.
- When no card names a server, the scanner asks for one at `/server-card` below its address, also on another host. When that answers with a card, it also asks that host for an address that does not exist.
- A session id that the server gives is sent back with the next messages. No `DELETE` is sent, so your server ends the session.

A server is asked when the AI catalog, a server card, `poppy.json`, or a link of the home page or `llms.txt` names it. A server that only a link names must be on your site or a subdomain. Its address must end in `/mcp`, or its host start with `mcp.`. It gets no `POST` when it answers the `GET` like a web page. A [private address](#private-addresses) or one that the [word test](#the-word-test) holds back is never asked. A server that uses the SSE transport, by its card or an address that ends in `/sse`, gets no message and no `GET` at its address, but can be asked for its card as above.

The exchange is made once in a run and serves several rules, but only when `mcp-server-responds` is in the run. Without that rule no `POST` is sent. The other rules then go by your files and a `GET` to each server, and are skipped when that cannot decide them.

#### Sign-in metadata

`oauth-server-metadata`, `oauth-protected-resource`, `oauth-chain-complete` and `auth-md` read how an agent signs in. They ask for these documents:

| Document | Of |
| --- | --- |
| `/.well-known/oauth-protected-resource`, also with the path of a resource behind it | Your site, and the MCP servers and the API on its host or a subdomain that ask for a token |
| `/.well-known/oauth-authorization-server` and `/.well-known/openid-configuration`, also with the path of an issuer | Your site, and the first 3 authorization servers that these documents or your OpenAPI document name, also on other hosts |
| `/auth.md`, or the text file on your site that the metadata names in `agent_auth.skill` | Your site |

- A run asks for at most 24 of these documents, with at most 40 requests, on your host and at most 3 other hosts. A subdomain counts as another host.
- No sign-in endpoint that the metadata names is asked. Addresses such as `authorization_endpoint`, `token_endpoint`, `registration_endpoint` and `jwks_uri` are read as text. No client is registered.
- Up to 5 redirects are followed, each only to the same kind of well-known address or to the same file name, also on another host within the limits.

To find what needs a sign-in, these rules also read what the rules about APIs and MCP servers read, and use the [MCP exchange](#mcp-servers).

#### A question and a search

With the `content`, `docs` or `all` profile, two rules use a service of your site:

- `nlweb-ask` sends one `GET` to `/ask` with the question `What is this site about?`. The answer can cost money on a site that answers with a language model.
- `agent-search` sends one `GET` to `/.well-known/search` for a word from the title of the home page.

#### DNS questions

`dns-aid` asks for `SVCB` and `TXT` records under `_agents` of the first 5 hosts in `dns`. For a host that starts with `www.` it also asks for those of the host without it. When there is a record, it asks for one of `_rollcall-none.<host>`, a name that does not exist, to tell the record from a wildcard. That is up to 32 questions for each host. The questions go to the resolver of the machine that runs the scan, which can pass them on. Each has 5 seconds for each of at most 2 servers. When a host has no such record, one more question, for `cloudflare.com`, shows whether the resolver passes on this kind of record. When it does not, the check is an error.

When your site is public, the scanner also looks up the address of [each host that it asks](#private-addresses), as every program does that connects to it.

#### Stop a kind of request

[Exclude](#exclude-a-rule) all the rules in a row to stop its requests. A rule outside your [profiles](#profiles) sends nothing.

| To stop | Exclude |
| --- | --- |
| Every `POST` | `mcp-server-responds` |
| The exchange with MCP servers and the `GET` requests to them | `mcp-server-responds`, `mcp-server-card`, `mcp-server-card-complete`, `agent-task-access`, `oauth-server-metadata`, `oauth-protected-resource`, `oauth-chain-complete`, `auth-md` |
| Every request to your API | `openapi-works`, `api-errors`, `api-rate-limits`, `cors-policy`, `x402`, `mpp`, `agent-checkout` |
| Every request for an operation that your API describes as paid | `x402`, `mpp`, `agent-checkout` |
| OAuth metadata, also on other hosts | `oauth-server-metadata`, `oauth-protected-resource`, `oauth-chain-complete`, `auth-md` |
| Files for agents on other hosts: a linked AI catalog, and the MCP server cards, agent cards and API descriptions that your files name | `ai-catalog`, `a2a-agent-card`, `api-catalog`, `openapi-published`, `openapi-detail`, `openapi-works`, `api-errors`, `api-rate-limits`, `cors-policy`, `mcp-server-responds`, `mcp-server-card`, `mcp-server-card-complete`, `agent-task-access`, `oauth-server-metadata`, `oauth-protected-resource`, `oauth-chain-complete`, `auth-md` |
| Links, sitemaps and skills on other hosts | `llms-txt-links-resolve`, `sitemap`, `llms-txt-coverage`, `agent-skills-index`, `pricing-page`, `developer-docs-linked` |
| The question to `/ask` | `nlweb-ask` |
| The search | `agent-search` |
| The request as `GPTBot` | `bot-http-access` |
| Repeated requests | `no-bot-interference` |
| DNS questions about agents | `dns-aid` |

Three things stay. A page of the run that redirects to another host is followed there. A rule that follows links, such as `llms-txt-links-resolve`, still asks an address in this table that your site links to. Other rules still ask for `/auth.md` and for an address that does not exist on your site.

### Own mode beside other scanners

Own mode is meant to run in place of the other scanners, not beside them. A run can name both, such as `scanners: afdocs,rollcall`. The run log and the reports then say that this is not the intended use. In such a run:

- `rollcall` is one more column, and a rule takes the worst verdict of all scanners.
- `urls` is required, with at most 10 URLs on one origin. `pages` in the config file is therefore not used.
- Profiles and exclusions apply to `rollcall` only. A rule that they leave out still counts by what the other scanners say.

## Outputs

| Output | Value |
| --- | --- |
| `report-json` | Path of `report.json`: the rows, the tally and each scanner's raw response |
| `scorecard` | Path of `scorecard.md`, which the action also appends to the job summary. When it is too long for a job summary, the summary holds a short version that names this file. |
| `report-html` | Path of `report.html`, the full report as one file that opens in a browser. See [Open the full report](#open-the-full-report) |
| `badge` | Path of `badge.svg` |
| `failing-pages` | Path of `failing-pages.md`, which lists every failing and warning page that a scanner named |
| `pass` | Rules that pass, without the accepted rules |
| `warn` | Rules with a warning, without the accepted rules |
| `fail` | Rules that fail, without the accepted rules |
| `skip` | Rules that no scanner gave a verdict |
| `applicable` | Rules that at least one scanner gave a verdict, without the accepted rules |
| `accepted` | Failing or warning rules that `accept-file` took out of the other counts. `0` without the file. |
| `excluded` | Rules that the `config` file [excluded](#exclude-a-rule), empty without the `rollcall` scanner |
| `not-checked` | Rules that the `rollcall` scanner [had no way to check](#what-can-be-checked-where), empty without it |
| `isitagentready-level` | The level `isitagentready.com` reports, empty when it gave none |
| `isagentready-score` | The score `isagentready.com` reports, empty when it gave none |
| `afdocs-score` | The score afdocs reports, empty when it gave none |

## Read the scorecard

The top of the scorecard says how many rules fail, in how many jobs. Below that are the tally, where the full report is, one line per scanner, and **Fix first**: a table of the jobs, the most severe first. The CLI prints this part only.

A job is a piece of work that fixes several rules, such as "Repair the markdown output". The [catalog](docs/catalog.md#jobs) gives every rule one job. A job is listed when at least one of its rules fails and is not [accepted](#accept-a-failure-you-chose), and its severity is that of its most severe failing rule.

The sections below the jobs are collapsed, and most titles have a count. Select a title to open the section:

| Section | Content |
| --- | --- |
| **Failing rules** | The failing rules of each job, in the order of the jobs |
| **Warnings** | The rules with a warning, highest severity first |
| **Accepted** | The rules that [`accept-file`](#accept-a-failure-you-chose) takes out of the two sections before it |
| **Scanners disagree** | What each scanner said about a rule that one passes and another fails |
| **Excluded** | The rules that the `config` file [excludes](#exclude-a-rule), each with its reason |
| **Not checked** | The rules that [no check of `rollcall` could judge](#what-can-be-checked-where), by reason |
| **Could not be checked** | The checks of `rollcall` for the whole site that ended in an error, each with its message |
| **All rules** | Every rule with each scanner's result, and a legend. In own mode, the rules that ran, with one result. |
| **Unmapped checks** | The checks that the catalog does not map |
| **Pages to fix** | The failing and warning pages of each rule, also when the rule passes, and the pages that `rollcall` could not check |
| Detail of each scanner | What the scanner says beyond its checks, and the URLs that did not answer |

A section with nothing to show is left out. A very long scanner message is cut and ends in `…`; `report.json` has all of it. A scorecard that is too long for a job summary is shortened there to its top and the accepted rules.

A rule's title states what is true when the site passes. An entry under **Failing rules** or **Warnings** puts `Failing:` or `Warning:` before the title. Below it are the goal of the rule, what each scanner that failed or warned found, and links. **Failing rules** links to those scanners' pages for the check and to the rule's references, **Warnings** to the scanners' pages only. Where Rollcall's own scanner judged the rule, a `How Rollcall judges it:` line under the goal can say by what thresholds. In own mode, a `See also:` line names the checks of the other scanners that the catalog maps to the rule.

With several `urls`, the level of `isitagentready` belongs to the first URL, and its line says so. When some URLs did not answer, the line reads such as `2 of 3 URLs`, and the detail of `isitagentready` lists each of them with the reason. When the first URL did not answer, there is no level and no list of what the next level requires, and the line says so, such as `no score; the first URL did not answer (1 of 2 URLs)`. The rules below it then hold the results of the URLs that did answer. In `report.json`, the scanner's `unanswered` field holds the same list.

| Mark | Meaning |
| --- | --- |
| 🟢 | pass |
| 🟡 | warn |
| 🔴 | fail |
| ⚪ | skip: the check does not apply or gives no verdict |
| ⚫ | error: the scanner could not run the check |
| empty cell | The scanner has no result for this rule |
| `(1/2 pages)` | Failing pages out of the pages the scanner tested, beside the scanner's own verdict. 🟢 with a count means that afdocs passed the check on its threshold and those pages still fail. When the pages have no tags, a page that afdocs could not fetch counts only in the checks where afdocs itself counts it. |
| `(1/2 pages warn)` | Under **Warnings**, the count of pages with a warning. Failing pages there read `(1/2 pages fail)`. |
| † | The answers differ with the pages judged; see **Scope difference** |
| ☑️ | An [accepted rule](#accept-a-failure-you-chose): in the tally, and beside its title under **Accepted** and in the table of all rules |

- **Verdict.** A rule takes the worst of `fail`, `warn` and `pass` that any scanner gave it. A rule with only `skip` and `error` results is `skip`.
- **Scanners disagree.** One scanner passes a rule and another fails it, and the page lists do not show a scope difference. A fail that names no page always counts as a disagreement. A warning beside a pass or a fail does not.
- **Scope difference (†).** One scanner passes and another fails, and every failing scanner failed only pages that no passing scanner passed. A page that fails under a passing afdocs check is not a page afdocs passed. An answer without a page list counts as an answer about the first URL. The † also marks a site-wide rule that one scanner answered differently from page to page.
- **Unavailable.** A scanner that cannot return a result shows `unavailable:` and the reason, and its column is empty. Causes include a network error, a rate limit, an afdocs option that afdocs rejects, and a time limit: 10 minutes for each hosted scanner, 45 minutes for afdocs and 30 minutes for `rollcall`. `isitagentready` is unavailable only when no URL answers. It sends no more URLs after 8 minutes, and reports those left with the reason `time limit`.
- **Not a new scan.** `isagentready.com` keeps the result of a site for one hour. A run in that hour gets the same result again, and the line of the scanner says `Not a new scan:` with the time of the scan. A change to the site after that time is not in the result. In `report.json`, the entry in `scanners` has `earlierScan`.
- **Unmapped checks.** A check the [catalog](docs/catalog.md) does not map has its own row. It does not change the tally, the badge or `fail-on`.

## Open the full report

`report.html` shows the same results as one page: the jobs with their rules, every page to fix with the rules it fails, and all rules by category. The file needs no other file and no network, and holds no script. You can send it to someone as it is.

To open it from the page of a workflow run, upload it without a zip:

```yaml
- name: Keep the readable report
  if: always()
  uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
  with:
    path: agentic-rollcall/report.html
    archive: false
```

- `archive: false` needs `actions/upload-artifact` v7 or later. The artifact takes the name of the file.
- The job summary links to the artifacts of the run. It cannot know whether your workflow uploads the file.
- Anyone who can read the repository's workflow runs can open the artifact.

## Accept a failure you chose

A site can fail a rule on purpose, such as a `robots.txt` that shuts out one crawler. An accept file lists those rules with your reason for each, so that they stop counting against the site. The scanners' verdicts stay in the report.

```yaml
accept:
  - rule: ai-crawlers-allowed
    reason: robots.txt shuts out one training crawler on purpose.
  - rule: referrer-policy
    reason: The CDN sets this header for the app host only.
    pin:
      isagentready: "No Referrer-Policy header found."
  - rule: link-headers
    reason: Only the home page needs them.
    pin:
      isitagentready:
        - "No Link headers on this page."
        - "The Link header names no agent resource."
```

The pinned messages are placeholders. Replace each with the real one from your own report, or the rule keeps counting: see [Pin a message](#pin-a-message).

Give the file to the action as `accept-file`, or to the CLI as `--accept-file`. A relative path starts at the working directory. The action needs a checkout step before it, or another step that creates the file. A copy to start from: [`examples/accept.yml`](examples/accept.yml).

> [!WARNING]
> The accept file is part of the gate. Anyone who can change the file that a run reads can accept every rule and turn `fail-on: fail` green. Review a change to it like a change to the workflow. When a trusted workflow scans a pull request from a fork, for example with `pull_request_target` or a central reusable workflow, read the file from the base branch, not from the fork's checkout.

| Key | Required | Meaning |
| --- | --- | --- |
| `accept` | yes | The list of entries. It is the only top-level key. |
| `rule` | yes | A rule id from [`catalog/rules.json`](catalog/rules.json) |
| `reason` | yes | Why the rule fails on purpose. It must not be empty. |
| `pin` | no | A map from a scanner id (`isitagentready`, `isagentready`, `afdocs` or `rollcall`) to the [message](#pin-a-message) that scanner gave, or to a list of its messages |

The scorecard shows titles, not rule ids. To find an id, search [`catalog/rules.json`](catalog/rules.json) for the title. In `report.json`, each entry of `rows` has `ruleId` beside `title`.

A rule is accepted whole. You cannot accept it for one page, one scanner or one crawler. An unmapped check cannot be accepted, and does not count in any case.

### What an accepted rule looks like

An entry takes effect when its rule fails or warns, and its [pin](#pin-a-message), if it has one, matches. Then:

- The rule leaves **Failing rules** or **Warnings** and is listed under **Accepted**: its title, your reason, and below them every distinct message of each scanner that fails or warns.
- The tally counts it under ☑️ `accepted` only. It is not in `pass`, `warn`, `fail`, `skip` or `applicable`.
- The badge and `fail-on` leave it out. When every rule with a verdict is accepted, the badge reads `n/a`.
- The table of all rules keeps each scanner's dot and adds ☑️ beside the title.
- Its failing and warning pages stay under **Pages to fix** and in `failing-pages.md`.
- In `report.json`, the row keeps its `verdict` and gains `accepted`: your `reason`, and `messages`, which lists every distinct message of each scanner that fails or warns.
- The run log names it by its rule id. The log names 20 accepted rules at most.

A scorecard that is shortened for the job summary keeps the accepted rules with their reasons, without the scanners' messages.

### Pin a message

Without a pin, a rule is accepted whatever the scanners say about it. With a pin, it is accepted only while every failing or warning message that a scanner gives for it is one you pinned.

To write a pin:

1. Add the entry to the accept file without a `pin`, and run a scan.
1. In `report.json`, find the entry of `rows` with your `ruleId`. Its `accepted.messages` lists every message to pin, under the id of each scanner that fails or warns.
1. Copy each message into `pin`, under the same scanner id, together with its double quotes. A JSON string is a valid YAML double-quoted value, so change nothing inside the quotes. For a scanner with several messages, write a list.

Do not copy from the scorecard: markdown escapes some characters, and a very long message is cut. **Failing rules** is not complete either. It lists only the scanners whose status is `fail`, with one message for each, while a pin must also cover a scanner that warns.

| Rule | Behavior |
| --- | --- |
| Comparison | The whole message. Leading, trailing and repeated whitespace is ignored. |
| Coverage | The pin must hold every distinct failing or warning message of every scanner, from all URLs in `urls` and all checks mapped to the rule. For a rule that judges pages, `rollcall` can give a different message for each page, and the pin must list every distinct one. |
| Several messages | A list under the scanner's id. A message may be in it once. |
| Messages that are gone | A pinned message that the scanner no longer gives does not break the pin. |
| Scanner | A pin may name only a scanner that has a check mapped to the rule. It may name `rollcall` for every rule. |
| No message | A rule cannot be pinned while a scanner that fails or warns on it gives no message. |

A message that holds a page count changes when the count changes.

When a pin stops matching, the rule counts again. It returns to **Failing rules** or **Warnings** with every current message that is not pinned, and with the messages that are pinned for that scanner. When the pin does not name the scanner, only the current messages are shown. In `report.json`, `acceptList.unmatchedPins` has one item for each message that is not pinned, whole, in `current`. The run log names the rule and the scanners.

> [!NOTE]
> A pin compares messages, not the status or the pages. A new failure that gives a message you already pinned stays accepted, and so does one that a scanner reports without a new message. Without a pin, an accepted rule stays accepted whatever the scanners say. To let you notice a change, the scorecard shows the current messages beside your reason. The shortened job summary leaves them out, and a very long message is cut.

### Entries that are not needed

An entry accepts nothing when its rule passes, or when no scanner judged the rule, for example because a scanner was unavailable or because the profiles leave the rule out. The scorecard lists it under **Not needed this run:**, and the run log names it. It never fails the run.

### Mistakes in the file

A mistake stops the run before any URL is sent: the action fails the step, and the CLI exits `2`. The error names the file and, where it can, the entry.

- The file cannot be read, or is not valid YAML.
- The file is not a mapping with an `accept` list.
- An entry is not a mapping.
- A key is unknown.
- A `rule` is missing, unknown or listed twice.
- A `reason` is missing or empty.
- A `pin` is not a mapping, is empty, or holds an empty message, an empty list or the same message twice.
- A `pin` names an unknown scanner, or a scanner other than `rollcall` with no check mapped to the rule.

An empty file, or a file of comments only, accepts nothing.

## Fail a run

`fail-on: fail` fails the step, and the CLI exits `1`, when at least one rule fails and is not [accepted](#accept-a-failure-you-chose). An error line states how many rules fail and names the scorecard file. An unavailable scanner, a check with an `error` status and an unmapped check never fail a run. A wrong input does, whatever `fail-on` is, except for the values in the `afdocs-config` file that [afdocs itself judges](#choose-the-pages-afdocs-reads).

> [!NOTE]
> A run in which every scanner is unavailable also succeeds. Its `applicable` output is `0`. That output is also `0` when every rule with a verdict is accepted; `accepted` is then above `0`.

## Publish the badge

`badge.svg` reads `agent ready` and the count of passing rules over applicable rules, such as `40/50`. [Accepted rules](#accept-a-failure-you-chose) are in neither count. It is red when a rule that is not accepted fails, yellow when such a rule warns, green otherwise, and grey with `n/a` when no rule is applicable. There is no blended score or grade.

The action writes the file. Your workflow publishes it, for example in one of these ways:

- Commit `agentic-rollcall/badge.svg` to a branch in a later step. That job needs `contents: write`.
- Copy it into your site's build output before you deploy, then link to it:

  ```markdown
  ![agent ready](https://example.com/badge.svg)
  ```

## Limits

- The two hosted scanners fetch your site themselves, so they need a public URL. For a preview or `localhost` build, use `scanners: afdocs` or `scanners: rollcall`.
- The hosted scanners set their own rate limits. `isagentready.com` limits requests by address, and a shared GitHub runner address can already be at its limit. The scanner then shows as unavailable.
- `isagentready.com` scans a site at most once an hour. To check a fix, wait until an hour after its last scan, which another run or another person may have started.
- [`accept-file`](#accept-a-failure-you-chose) takes a whole rule out of the counts. It does not change what is judged. `scanners`, and `checks` and `skipChecks` in the afdocs config file, narrow that. For `rollcall`, [profiles](#profiles) and [exclusions](#exclude-a-rule) do.

## Scanners and credits

| Scanner | Run as | Licence of the code this project uses |
| --- | --- | --- |
| [isitagentready.com](https://isitagentready.com/) | A hosted service | No code: this project calls the service |
| [isagentready.com](https://isagentready.com/) | A hosted service, called through the [`isagentready`](https://github.com/isagentready/isagentready-cli) npm package | MIT |
| [afdocs](https://afdocs.dev/) | The [`afdocs`](https://github.com/agent-ecosystem/afdocs) npm package | MIT |

Each of these scanners defines its own checks and verdicts. This project maps them onto one catalog and reports them. The `rollcall` scanner is this project's own code, under the [MIT licence](LICENSE).

The bundles in `dist/` contain these packages and the packages they depend on, and [`dist/licenses.txt`](dist/licenses.txt) holds the licence notice of each. `report.html` embeds the [Sora](https://github.com/sora-xor/sora-font) font, whose licence is in [`assets/sora-LICENSE.txt`](assets/sora-LICENSE.txt).

## More

- [Rule catalog](docs/catalog.md)
- [Design](docs/specs/agentic-rollcall-design.md), and the [design of the own scanner](docs/specs/issue-044-20261230-own-scanner-design.md)
- [Architecture decision records](docs/adrs/README.md)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)

## License

[MIT](LICENSE)

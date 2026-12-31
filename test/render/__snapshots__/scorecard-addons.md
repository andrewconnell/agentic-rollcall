## 1 rule fails on http://localhost:4000/, in 1 job

🔴 1 fail · 🟡 1 warn · 🟢 1 pass · ⚪ 1 skipped

Profiles: content, ecommerce. 12 rules are outside these profiles and were not run.

Full report: [report.html](report.html)

- [Rollcall's own checks](https://github.com/andrewconnell/agentic-rollcall): 4 pages; local, no URL is sent to a scanning service
- [Ahrefs](https://ahrefs.com/site-audit): 7 findings, `as of Ahrefs' last crawl`; in no count

### Fix first

| # | Job | Severity | Rules |
| --- | --- | --- | --- |
| 1 | Fix the page templates | 🟡 Medium | 1 |

<details><summary><b>Failing rules (1)</b></summary>

#### Fix the page templates

- 🔴 **Failing: Images have a text alternative** (medium)
  - Goal: Every image carries alternative text, or an empty alt attribute when it is only decoration.
  - rollcall (2/4 pages): 2 of 5 images have no alt attribute.
  - Ahrefs (`as of Ahrefs' last crawl`): `Images without a text` (`Error`, `crawled`: 12)
  - See also: IsAgentReady (ia.image-alt)
  - Links: [reference](https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html)

</details>

<details><summary><b>Warnings (1)</b></summary>

- 🟡 **Warning: llms.txt is laid out so a parser can read it** (medium)
  - Goal: The file has one title, a short summary, and lists of links grouped under headings, as llmstxt.org describes.
  - rollcall: llms.txt has no summary under its title.
  - Ahrefs (`as of Ahrefs' last crawl`): `Index file is incomplete` (`Warning`, `crawled`: 1)
  - See also: afdocs (llms-txt-valid)

</details>

<details><summary><b>Excluded (1)</b></summary>

- **An XML sitemap is published**: The build adds the sitemap when it deploys.

Not needed this run:
- 'mcp-server-card' is excluded, but the profiles already leave it out

</details>

<details><summary><b>Not checked (5)</b></summary>

- needs the public site (1)
  - The site uses HTTPS
- needs a browser (1)
  - Controls work from the keyboard
- needs a hosted service (1)
  - AI answers cite the pages
- not checked yet (2)
  - Editorial pages state their dates
  - Checkout accepts agent payments

</details>

<details><summary><b>Could not be checked (1)</b></summary>

- **robots.txt is served**: no answer within 20 seconds

</details>

<details><summary><b>Findings of Ahrefs (6)</b></summary>

From Ahrefs, `as of Ahrefs' last crawl`, not of this scan. A finding changes no result and is in no count.

| Rule | Finding | Level | `crawled` | This scan |
| --- | --- | --- | --- | --- |
| Images have a text alternative | `Images without a text` | `Error` | 12 | fails |
| llms.txt is laid out so a parser can read it | `Index file is incomplete` | `Warning` | 1 | warns |
| Pages have a descriptive title | `Titles are too long` |  | 3 | passes |
| An XML sitemap is published | `Sitemap is missing` | `Notice` | 1 | not judged: excluded |
| AI answers cite the pages | `Page is not cited` | `Warning` | 14 | not judged: needs a hosted service |
| An API catalog is published | `API is not described` | `Notice` | 2 | not judged: left out by the profiles |

</details>

<details><summary><b>All rules (4)</b></summary>

Each dot is Rollcall's own verdict: 🟢 pass, 🟡 warn, 🔴 fail, ⚪ skip (does not apply, or no verdict), ⚫ error (the check could not run). (n/m pages) means that n of the m pages scanned fail.

| Category | Rule | Result |
| --- | --- | --- |
| discovery | robots.txt is served | ⚫ |
|  | llms.txt is laid out so a parser can read it | 🟡 |
| content | Pages have a descriptive title | 🟢 · 1 page could not be checked |
|  | Images have a text alternative | 🔴 (2/4 pages) · 1 page could not be checked |

</details>

<details><summary><b>Unmapped findings of Ahrefs (1)</b></summary>

From Ahrefs, `as of Ahrefs' last crawl`. No rule of the catalog covers these yet, and they are in no count.

| Finding | Level | `crawled` |
| --- | --- | --- |
| `<img src=x> \| [a](javascript:x) ## [error]` | `Error` | 5 |

</details>

<details><summary><b>Pages to fix, or that could not be checked (3)</b></summary>

#### Pages have a descriptive title

- ⚫ [http://localhost:4000/gone](http://localhost:4000/gone) (rollcall, could not be checked: the page answered 404)

#### Images have a text alternative

- 🔴 [http://localhost:4000/about](http://localhost:4000/about) (rollcall)
- 🔴 [http://localhost:4000/blog](http://localhost:4000/blog) (rollcall)
- ⚫ [http://localhost:4000/gone](http://localhost:4000/gone) (rollcall, could not be checked: the page answered 404)

</details>

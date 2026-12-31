## 15 rules fail on https://www.andrewconnell.com/, in 7 jobs

🔴 15 fail · 🟡 10 warn · 🟢 49 pass · ⚪ 41 skipped · ☑️ 1 accepted

Full report: [report.html](report.html)

- [IsItAgentReady](https://isitagentready.com/): Level 4 — Agent-Integrated (first URL; 2 URLs scanned)
- [IsAgentReady](https://isagentready.com/): C · 74 (site)
- [afdocs](https://afdocs.dev/): A · 98 (10 pages)

### Fix first

| # | Job | Severity | Rules |
| --- | --- | --- | --- |
| 1 | Correct the server responses and headers | 🟡 Medium | 2 |
| 2 | Repair the markdown output | 🟡 Medium | 1 |
| 3 | Fix the page templates | 🟡 Medium | 2 |
| 4 | Add the pages agents look for | 🟡 Medium | 2 |
| 5 | Publish the sign-in metadata | 🟡 Medium | 3 |
| 6 | Publish the agent discovery files | ⚪ Low | 4 |
| 7 | Offer page actions through WebMCP | ⚪ Low | 1 |

<details><summary><b>Failing rules (15)</b></summary>

#### Correct the server responses and headers

- 🔴 **Failing: Responses carry Link headers for agents** (medium)
  - Goal: Page responses use the HTTP Link header to name related machine-readable resources, such as an API catalog.
  - isitagentready (1/2 pages): No Link headers found on target page
  - Links: [reference](https://www.rfc-editor.org/rfc/rfc8288), [reference](https://www.rfc-editor.org/rfc/rfc9727)
- 🔴 **Failing: A Referrer-Policy is set** (medium)
  - Goal: Responses state what part of a page address is passed on when a client follows a link.
  - isagentready: Referrer-Policy header is not set.
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.referrer-policy), [reference](https://www.w3.org/TR/referrer-policy/)

#### Repair the markdown output

- 🔴 **Failing: Markdown and HTML say the same thing** (medium)
  - Goal: The markdown version of a page contains the same substantive content as the HTML version.
  - afdocs (1/10 pages): 1 of 10 pages have substantive content differences between markdown and HTML (avg 7% missing)
  - Links: [afdocs](https://agentdocsspec.com/spec/web/observability/#markdown-content-parity), [reference](https://agentdocsspec.com/spec/web/)

#### Fix the page templates

- 🔴 **Failing: Editorial pages state their dates** (medium)
  - Goal: An editorial page gives its publication or modification date in a form a machine can read.
  - isagentready: This editorial page has no valid modification or publication date.
  - In the accept file, but isagentready says something that is not pinned.
    - Pinned: An older message.
    - Now: This editorial page has no valid modification or publication date.
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.content-freshness), [reference](https://schema.org/dateModified)
- 🔴 **Failing: Form fields declare their purpose** (medium)
  - Goal: Fields for common personal details have an autocomplete attribute that says what belongs in them.
  - isagentready: 0/1 applicable form inputs have autocomplete attributes (1 missing).
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.form-autocomplete), [reference](https://www.w3.org/WAI/WCAG22/Understanding/identify-input-purpose.html)

#### Add the pages agents look for

- 🔴 **Failing: The home page links to developer documentation** (medium)
  - Goal: Someone who starts at the front page can reach the developer documentation through a visible link.
  - isagentready: The home page does not link to developer documentation (/docs, /developers or /api).
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.developer-docs-link)
- 🔴 **Failing: An SDK or command-line tool is offered** (medium)
  - Goal: The site shows how to install an SDK or a command-line tool for its product.
  - isagentready: No package registry link, install command or SDK or CLI entry was found.
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.sdk-cli)

#### Publish the sign-in metadata

- 🔴 **Failing: OAuth server metadata is published** (medium)
  - Goal: A site with its own OAuth or OpenID Connect server publishes that server's metadata at a well-known address.
  - isitagentready (2/2 pages): No OAuth/OIDC discovery metadata found
  - Links: [reference](https://www.rfc-editor.org/rfc/rfc8414), [reference](https://openid.net/specs/openid-connect-discovery-1_0.html)
- 🔴 **Failing: The protected-resource document names the right resource** (medium)
  - Goal: A site with protected resources serves /.well-known/oauth-protected-resource, and the resource value in it matches the address that agents call.
  - isitagentready (2/2 pages): No OAuth Protected Resource Metadata found
  - Links: [reference](https://www.rfc-editor.org/rfc/rfc9728)
- 🔴 **Failing: auth.md explains agent registration** (low)
  - Goal: The site serves an auth.md file that tells an agent how to register, either on its own or together with OAuth metadata.
  - isitagentready (2/2 pages): auth.md exists but agent_auth metadata was not found
  - Links: [reference](https://workos.com/auth-md)

#### Publish the agent discovery files

- 🔴 **Failing: Agent Skills are listed in an index** (low)
  - Goal: The site lists the skills it offers to agents in /.well-known/agent-skills/index.json.
  - isitagentready (2/2 pages): Agent Skills index not found
  - isagentready: No Agent Skills index found at /.well-known/agent-skills/index.json or /.well-known/skills/index.json.
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.agent-skills-index), [reference](https://github.com/cloudflare/agent-skills-discovery-rfc), [reference](https://agentskills.io/)
- 🔴 **Failing: A2A clients can find the agent card** (low)
  - Goal: A site that runs an agent describes it in /.well-known/agent-card.json.
  - isitagentready (2/2 pages): A2A Agent Card not found
  - isagentready: No A2A Agent Card found at /.well-known/agent-card.json or /.well-known/agent.json.
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.a2a-agent-card), [reference](https://a2a-protocol.org/latest/specification/)
- 🔴 **Failing: Agents can search the site** (low)
  - Goal: One request to /.well-known/search returns results from the whole site.
  - isitagentready (2/2 pages): No Search for Agents endpoint found
  - Links: [reference](https://developers.cloudflare.com/ai-search/how-to/search-for-agents/)
- 🔴 **Failing: Personal agents get a discovery file** (low)
  - Goal: The site tells personal agents how to deal with it in /.well-known/poppy.json, as the Personal Agent Protocol defines.
  - isitagentready (2/2 pages): Personal Agent Protocol manifest not found
  - Links: [reference](https://personalagentprotocol.org/docs/1.0/spec)

#### Offer page actions through WebMCP

- 🔴 **Failing: The page offers WebMCP tools** (low)
  - Goal: The page exposes its main actions to browser agents as WebMCP tools, through form attributes or a script.
  - isitagentready (2/2 pages): No WebMCP tools detected on page load
  - isagentready: No WebMCP signals found.
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.webmcp-declarative), [reference](https://webmachinelearning.github.io/webmcp/)

</details>

<details><summary><b>Warnings (10)</b></summary>

- 🟡 **Warning: HTML pages hold a readable amount of text** (medium)
  - Goal: The words left on a page after its HTML markup is removed are few enough that an agent does not cut them off.
  - afdocs (2/10 pages warn): 2 of 10 pages convert to 50K–100K chars (max 287K HTML → 62K markdown (74% boilerplate))
  - Links: [afdocs](https://agentdocsspec.com/spec/web/page-size/#page-size-html)
- 🟡 **Warning: Links in markdown are absolute** (medium)
  - Goal: Markdown pages use full addresses that work, so a link survives when the text is read away from its source.
  - afdocs (6/10 pages warn): 6 of 10 markdown pages carry links that lose their target once the base URL is gone (root-relative links (6))
  - Links: [afdocs](https://agentdocsspec.com/spec/web/content-structure/#markdown-link-portability)
- 🟡 **Warning: Headings follow a clear order** (medium)
  - Goal: Headings form an outline that goes down one level at a time.
  - isagentready: A heading level is skipped in the document order (for example, &lt;h1&gt; followed by &lt;h3&gt;).
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.heading-hierarchy)
- 🟡 **Warning: Agents can do tasks through an interface** (medium)
  - Goal: A site that expects agents to act lets them do its main tasks through MCP or a command-line tool.
  - isagentready: Task-interface coverage is incomplete or unknown (surfaces: mcp, auth, MCP protocol: false, documented CLI: false).
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.agent-task-access)
- 🟡 **Warning: OAuth metadata is complete enough to sign in** (medium)
  - Goal: The authorization server that the site names publishes full metadata, including PKCE with S256 and the scopes a client may request.
  - isagentready: The site publishes part of the auth metadata that an agent needs, but not a complete OAuth chain with PKCE S256 and scopes.
- 🟡 **Warning: The MCP server answers** (medium)
  - Goal: The advertised MCP endpoint completes the opening exchange and lists its tools.
  - isagentready: The MCP server at https://www.andrewconnell.com/mcp refused the request without credentials (HTTP 401), so the scanner could not verify it. No tools were called.
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.mcp-live)
- 🟡 **Warning: HSTS is enabled** (medium)
  - Goal: Responses carry a Strict-Transport-Security header that keeps clients on HTTPS for a long period.
  - isagentready: HSTS active with max-age=31536000. If you serve content on subdomains, consider adding includeSubDomains.
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.hsts)
- 🟡 **Warning: An AI catalog is published** (low)
  - Goal: The site lists its agent resources, such as MCP servers and skills, in /.well-known/ai-catalog.json and links to that file.
  - isagentready: Validated an AI Catalog at https://www.andrewconnell.com/.well-known/ai-catalog.json, but its homepage head or HTTP Link advertisement is missing.
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.ai-catalog)
- 🟡 **Warning: MCP servers have a published card** (low)
  - Goal: Each MCP server of the site has a card at a location that clients know to check.
  - isagentready: The site publishes its MCP server card at the legacy location https://www.andrewconnell.com/.well-known/mcp/server-card.json.
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.mcp-discovery)
- 🟡 **Warning: The MCP server card is complete** (low)
  - Goal: The card tells a client everything it needs before it connects: who the server is, where it answers, what it can do and how to sign in.
  - isagentready: Checked MCP discovery document at https://www.andrewconnell.com/.well-known/mcp/server-card.json. Issues: missing auth metadata.
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.mcp-server-card)

</details>

<details><summary><b>Accepted (1)</b></summary>

- ☑️ **robots.txt allows AI crawlers** (high)
  - Reason: Amazonbot is shut out on purpose.
  - IsAgentReady 🔴: Some AI crawlers are disallowed at the root: Amazonbot. Full access: ChatGPT-User, Claude-User, PerplexityBot, Claude-SearchBot, OAI-SearchBot, *, Perplexity-User.
  - Links: [IsAgentReady](https://isagentready.com/en/methodology/checkpoints/ia.ai-crawler-directives), [reference](https://www.rfc-editor.org/rfc/rfc9309)

</details>

<details><summary><b>All rules (116)</b></summary>

Each dot is the scanner's own verdict: 🟢 pass, 🟡 warn, 🔴 fail, ⚪ skip (does not apply, or no verdict), ⚫ error (the scanner could not run the check). An empty cell means that the scanner does not check the rule or was unavailable. (n/m pages) means that n of the m pages the scanner tested fail; afdocs passes some checks on a threshold, so a passing rule can still have failing pages. † means that the answers differ with the pages judged: a site-wide rule varied between pages, or a scanner failed only pages that no passing scanner passed. ☑️ accepted by the site owner (not counted).

| Category | Rule | isitagentready | isagentready | afdocs |
| --- | --- | --- | --- | --- |
| discovery | robots.txt is served | 🟢 | 🟢 |  |
|  | An XML sitemap is published | 🟢 | 🟢 |  |
|  | llms.txt is published |  | 🟢 | 🟢 |
|  | llms.txt is laid out so a parser can read it |  |  | 🟢 |
|  | Links in llms.txt work |  |  | 🟢 |
|  | llms.txt is short enough to read whole |  |  | 🟢 |
|  | llms.txt leads to markdown, not HTML |  |  | 🟢 |
|  | llms.txt covers the site |  |  | 🟢 |
|  | HTML pages point to llms.txt |  |  | 🟢 |
|  | Markdown pages point to llms.txt |  |  | 🟢 |
|  | Responses carry Link headers for agents | 🔴 (1/2 pages) † | 🟢 |  |
|  | An API catalog is published | 🟢 | 🟢 |  |
|  | The home page links to developer documentation |  | 🔴 |  |
|  | Pricing has its own page |  | ⚪ |  |
|  | AI answers cite the pages |  |  |  |
|  | Pages stay a source for AI answers |  |  |  |
|  | An AI catalog is published | 🟢 | 🟡 |  |
|  | Agent Skills are listed in an index | 🔴 (2/2 pages) | 🔴 |  |
|  | DNS records announce agent endpoints | 🟢 | 🟢 |  |
|  | Page changes are announced through IndexNow |  |  |  |
| access | The site uses HTTPS |  | 🟢 |  |
|  | Bots get a normal response |  | 🟢 |  |
|  | robots.txt allows AI crawlers ☑️ |  | 🔴 |  |
|  | robots.txt opens each public page to AI search |  |  |  |
|  | Pages open without signing in |  |  | 🟢 |
|  | Gated content has another way in |  |  | ⚪ |
|  | Repeated requests are not blocked |  |  | 🟢 |
|  | Pages allow indexing and snippets |  | 🟢 |  |
|  | Missing pages return an error status |  | 🟢 | 🟢 |
|  | A moved page answers with a simple redirect |  |  | 🟢 |
|  | Cache headers let updates through |  |  | 🟢 |
|  | The server answers AI crawlers quickly |  |  |  |
|  | robots.txt names AI crawlers | 🟢 |  |  |
| content | Content does not depend on scripts |  | 🟢 | 🟢 |
|  | Pages are served as markdown on request | 🟢 | 🟢 | 🟢 |
|  | Pages have a markdown address |  |  | 🟢 |
|  | Markdown and HTML say the same thing |  |  | 🔴 (1/10 pages) |
|  | Markdown arrives in one piece |  |  | 🟢 |
|  | Markdown pages are a readable size |  |  | 🟢 |
|  | HTML pages hold a readable amount of text |  |  | 🟡 |
|  | HTML pages are small to download |  |  | 🟢 |
|  | Content starts near the top |  |  | 🟢 |
|  | Bulk data does not swamp a page |  |  | 🟢 |
|  | Tabbed content stays small when expanded |  |  | 🟢 |
|  | Headings inside tabs name their variant |  |  | 🟢 |
|  | Links in markdown are absolute |  |  | 🟡 |
|  | Code fences in markdown are closed |  |  | 🟢 |
|  | Pages have a descriptive title |  | 🟢 |  |
|  | Headings follow a clear order |  | 🟡 |  |
|  | Page regions use semantic elements |  | 🟢 |  |
|  | The page language is declared |  | 🟢 |  |
|  | Images have a text alternative |  | 🟢 |  |
|  | Link text says where the link goes |  | 🟢 |  |
|  | aria-hidden does not hide live controls |  | 🟢 |  |
|  | Structured data is valid |  | 🟢 |  |
|  | Structured data describes the main content |  | ⚪ |  |
|  | Structured data entities refer to each other |  | 🟢 |  |
|  | Visible FAQs have FAQPage markup |  | ⚪ |  |
|  | Listing pages describe their list |  |  |  |
|  | Editorial pages state their dates |  | 🔴 |  |
|  | Articles are kept up to date |  |  |  |
|  | The modification date follows the content |  |  |  |
|  | Each page says something of its own |  |  |  |
|  | Documentation pages are structured text |  | ⚪ |  |
| interfaces | Agents can do tasks through an interface |  | 🟡 |  |
|  | An OpenAPI document is published |  | ⚪ |  |
|  | OpenAPI operations are described in full |  | ⚪ |  |
|  | The API behaves as its OpenAPI document says |  | ⚪ |  |
|  | API errors are structured |  | ⚪ |  |
|  | OAuth server metadata is published | 🔴 (2/2 pages) |  |  |
|  | The protected-resource document names the right resource | 🔴 (2/2 pages) |  |  |
|  | OAuth metadata is complete enough to sign in |  | 🟡 |  |
|  | The MCP server answers |  | 🟡 |  |
|  | Form fields have labels |  | 🟢 |  |
|  | Form fields declare their purpose |  | 🔴 |  |
|  | Buttons have a name |  | 🟢 |  |
|  | Controls work from the keyboard |  | 🟢 |  |
|  | Interactive widgets expose their state |  | ⚪ |  |
|  | An SDK or command-line tool is offered |  | 🔴 |  |
|  | MCP servers have a published card | 🟢 | 🟡 |  |
|  | The MCP server card is complete |  | 🟡 |  |
|  | MCP tools link their app views |  | ⚪ |  |
|  | API responses state their rate limits |  | ⚪ |  |
|  | A2A clients can find the agent card | 🔴 (2/2 pages) | 🔴 |  |
|  | auth.md explains agent registration | 🔴 (2/2 pages) |  |  |
|  | Agents can search the site | 🔴 (2/2 pages) |  |  |
|  | An NLWeb ask endpoint is offered |  | ⚪ |  |
|  | Personal agents get a discovery file | 🔴 (2/2 pages) |  |  |
|  | The page offers WebMCP tools | 🔴 (2/2 pages) | 🔴 |  |
|  | WebMCP covers the main forms |  | ⚪ |  |
|  | WebMCP forms are well described |  | ⚪ |  |
|  | Sensitive WebMCP forms wait for the user |  | ⚪ |  |
|  | WebMCP tool definitions are safe to expose |  | ⚪ |  |
|  | Checkout accepts agent payments |  | ⚪ |  |
|  | ACP support is announced | ⚪ | ⚪ |  |
|  | A UCP profile is published | ⚪ | ⚪ |  |
|  | x402 payments are supported | ⚪ | ⚪ |  |
|  | MPP payment terms are published | ⚪ | ⚪ |  |
|  | AP2 support is announced | ⚪ | ⚪ |  |
| trust | HSTS is enabled |  | 🟡 |  |
|  | A Content-Security-Policy is set |  | 🟢 |  |
|  | Content type sniffing is turned off |  | 🟢 |  |
|  | The site controls who may frame its pages |  | 🟢 |  |
|  | A Referrer-Policy is set |  | 🔴 |  |
|  | The API states which origins may call it |  | ⚪ |  |
|  | Structured data identifies the site |  | 🟢 |  |
|  | The site says who is behind it |  | 🟢 |  |
|  | Editorial pages name their author |  | ⚪ |  |
|  | robots.txt states a policy for training crawlers |  | ⚪ |  |
|  | robots.txt treats training crawlers alike |  |  |  |
|  | robots.txt states how content may be used | 🟢 |  |  |
|  | Content-Usage preferences are stated |  | ⚪ |  |
|  | robots.txt uses the shared training token |  | ⚪ |  |
|  | A TDMRep declaration is published |  | ⚪ |  |
|  | An ai.txt policy is published |  | ⚪ |  |
|  | Bots the site runs can be verified | ⚪ |  |  |

</details>

<details><summary><b>Pages to fix (9)</b></summary>

#### Responses carry Link headers for agents

- 🔴 [https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/](https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/) (isitagentready)

#### Agent Skills are listed in an index

- 🔴 [https://www.andrewconnell.com/](https://www.andrewconnell.com/) (isitagentready)
- 🔴 [https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/](https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/) (isitagentready)

#### Markdown and HTML say the same thing

- 🔴 [https://www.andrewconnell.com/courses/mastering-the-sharepoint-framework/](https://www.andrewconnell.com/courses/mastering-the-sharepoint-framework/) (afdocs)
- 🟡 [https://www.andrewconnell.com/articles/better-agent-instructions-pto-agent-prompting/](https://www.andrewconnell.com/articles/better-agent-instructions-pto-agent-prompting/) (afdocs)
- 🟡 [https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/](https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/) (afdocs)
- 🟡 [https://www.andrewconnell.com/articles/agent-instructions-simplified-technical-english-asd-ste100/](https://www.andrewconnell.com/articles/agent-instructions-simplified-technical-english-asd-ste100/) (afdocs)

#### HTML pages hold a readable amount of text

- 🟡 [https://www.andrewconnell.com/courses/mastering-the-sharepoint-framework/](https://www.andrewconnell.com/courses/mastering-the-sharepoint-framework/) (afdocs)
- 🟡 [https://www.andrewconnell.com/talks/](https://www.andrewconnell.com/talks/) (afdocs)

#### Links in markdown are absolute

- 🟡 [https://www.andrewconnell.com/articles/better-agent-instructions-pto-agent-prompting/](https://www.andrewconnell.com/articles/better-agent-instructions-pto-agent-prompting/) (afdocs)
- 🟡 [https://www.andrewconnell.com/articles/microsoft-365-copilot-mcp-apps-01-interactive-widgets/](https://www.andrewconnell.com/articles/microsoft-365-copilot-mcp-apps-01-interactive-widgets/) (afdocs)
- 🟡 [https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/](https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/) (afdocs)
- 🟡 [https://www.andrewconnell.com/articles/agent-instructions-simplified-technical-english-asd-ste100/](https://www.andrewconnell.com/articles/agent-instructions-simplified-technical-english-asd-ste100/) (afdocs)
- 🟡 [https://www.andrewconnell.com/articles/microsoft-teams-sdk-evolution-2025/](https://www.andrewconnell.com/articles/microsoft-teams-sdk-evolution-2025/) (afdocs)
- and 1 more

#### OAuth server metadata is published

- 🔴 [https://www.andrewconnell.com/](https://www.andrewconnell.com/) (isitagentready)
- 🔴 [https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/](https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/) (isitagentready)

#### The protected-resource document names the right resource

- 🔴 [https://www.andrewconnell.com/](https://www.andrewconnell.com/) (isitagentready)
- 🔴 [https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/](https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/) (isitagentready)

#### A2A clients can find the agent card

- 🔴 [https://www.andrewconnell.com/](https://www.andrewconnell.com/) (isitagentready)
- 🔴 [https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/](https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/) (isitagentready)

#### auth.md explains agent registration

- 🔴 [https://www.andrewconnell.com/](https://www.andrewconnell.com/) (isitagentready)
- 🔴 [https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/](https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/) (isitagentready)

#### Agents can search the site

- 🔴 [https://www.andrewconnell.com/](https://www.andrewconnell.com/) (isitagentready)
- 🔴 [https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/](https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/) (isitagentready)

#### Personal agents get a discovery file

- 🔴 [https://www.andrewconnell.com/](https://www.andrewconnell.com/) (isitagentready)
- 🔴 [https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/](https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/) (isitagentready)

#### The page offers WebMCP tools

- 🔴 [https://www.andrewconnell.com/](https://www.andrewconnell.com/) (isitagentready)
- 🔴 [https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/](https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/) (isitagentready)

</details>

<details><summary><b>isitagentready detail</b></summary>

#### To reach Level 5: Agent-Native

| Check | What to do | Links |
| --- | --- | --- |
| authMd | (requirement text removed from fixture) | [spec](https://workos.com/auth-md), [spec](https://github.com/workos/auth.md), [skill](https://isitagentready.com/.well-known/agent-skills/auth-md/SKILL.md) |
| a2aAgentCard | (requirement text removed from fixture) | [spec](https://a2a-protocol.org/latest/specification/), [spec](https://a2a-protocol.org/latest/topics/agent-discovery/), [skill](https://isitagentready.com/.well-known/agent-skills/a2a-agent-card/SKILL.md) |
| agentSkills | (requirement text removed from fixture) | [spec](https://github.com/cloudflare/agent-skills-discovery-rfc), [spec](https://agentskills.io/), [skill](https://isitagentready.com/.well-known/agent-skills/agent-skills/SKILL.md) |

</details>

<details><summary><b>isagentready detail</b></summary>

#### Score by category

| Category | Score |
| --- | --- |
| Agent Protocols | 34/150 |
| AI Content Discovery | 120/150 |
| Security &amp; Trust | 52/67 |
| Content &amp; Semantics | 220/240 |
| AI Search Signals | 32/32 |

</details>

<details><summary><b>afdocs detail</b></summary>

#### Score by section

| Section | Score | Grade | Pages |
| --- | --- | --- | --- |
| articles | 98 | A | 5 |
| pages | 98 | A | 5 |

#### Diagnostics

- **warning:** 3 generated pages show several symptoms of the same flattening problem. https://www.andrewconnell.com/articles/better-agent-instructions-pto-agent-prompting/: inconsistent (18% of the HTML content is missing from the markdown); unnavigable (5 of 9 links are relative). https://www.andrewconnell.com/articles/microsoft-365-copilot-spfx-copilot-ux-01-what-spfx-does-for-you/: inconsistent (8% of the HTML content is missing from the markdown); unnavigable (6 of 16 links are relative). https://www.andrewconnell.com/articles/agent-instructions-simplified-technical-english-asd-ste100/: inconsistent (16% of the HTML content is missing from the markdown); unnavigable (3 of 7 links are relative). Each check flags one symptom, but the cause is shared: the markdown variant is a second rendering pipeline, and it needs the same QA the HTML pipeline gets.
  - What to do: Treat these as one pipeline problem rather than separate findings. Review the generator that produces the agent-facing representation of the affected pages for how it dumps widget data, whether it inherits UI pagination or a default filter, and how it writes links, then re-run embedded-data-serialization, single-fetch-completeness, markdown-content-parity, and markdown-link-portability together on those pages.

</details>

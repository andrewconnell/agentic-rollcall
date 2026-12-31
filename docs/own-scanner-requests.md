# What the own scanner requests

This page has the details behind [Requests](../README.md#requests) in the README, which lists the kinds of request, what is never sent and which rules to exclude.

## Limits

These limits hold for every `GET` and `POST`:

| Limit | Value |
| --- | --- |
| Requests at the same time | 4 |
| Pause between requests to one host | 100 ms |
| Time for one request | 20 seconds. For a page of the run, its redirects are included. |
| Redirects for one request | 10 for a page of the run, 5 for [another page or file](#redirects), and fewer or none where a section below says so |
| Size of one response | 5 MB. The rest is not read. Of a web page in place of a markdown version, only the first 64 KB are kept. |
| Time for the whole scan | 30 minutes, then the scanner is unavailable |

Checks share answers, so a `GET` for the same address with the same headers is sent once in a run. There are three exceptions. `no-bot-interference` repeats requests on purpose. So does `ai-crawler-response-time` for a slow page. An address that was asked for its status only is asked again when another rule needs its content.

## Private addresses

When your site is public, the scanner asks no private or local address that a page, a file or a redirect names. It looks at the host in two ways:

- **As it is written.** Examples are `http://localhost:3000` and `http://169.254.169.254`. A name without a dot is private too, and so is one with an ending that only private networks use: `.localhost`, `.local`, `.internal`, `.svc`, `.lan`, `.localdomain`, `.home`, `.home.arpa`, `.corp`, `.intranet`, `.consul`, `.docker` or `.private`.
- **By where its name leads.** The scanner resolves each host name once in a run, before the first request to it. When one of the addresses is private, the host is not asked. This holds for your own host too: when your public name leads to a private address on the machine that runs the scan, the pages give errors with this reason. A name that cannot be resolved is not asked either, except that of your site, with or without `www.`. On a machine that reaches the web through a proxy and cannot resolve names, only your site is asked.

The reason in the report then says that the address is private or not public, or that the name could not be resolved. A rule never fails for it. The one exception to all of this is the host and port of `pages.sitemap.url` in your config file. A scan of a private or local site has no such limit.

> [!WARNING]
> This is not a defense against a hostile DNS server. A name can lead to another address when the request is sent than when the scanner looked. When the machine that runs the scan can reach private services, scan only sites that you trust.

## Pages and files

Each page of the run gets one `GET`, and so do the well-known files that the rules name, such as `/robots.txt`, `/llms.txt` or `/openapi.json`. The scanner also tries usual addresses of pages, such as `/about`, `/pricing` and `/docs`, and asks for a few addresses that do not exist, to tell a real answer from one that the site gives for every address.

With the `content`, `docs` or `all` profile, a run makes up to 5 more requests for each page to find its markdown version. These ask for the page with an `Accept: text/markdown` header, and for addresses derived from its own, such as `/about.md`. One can ask for the markdown address that the page links to on the site. With `docs` or `all`, up to 6 more follow links of the markdown version that are on the site. A run of 200 pages can therefore make up to 1,200 requests for its pages with the `content` profile, and up to 2,400 with `docs` or `all`. A redirect adds a request.

The other requests are for the whole site. Each has a fixed limit, which the `judging` field of its rule or its check states. These go further than the usual files of your site:

| Rule | What it requests |
| --- | --- |
| `bot-http-access` | The home page as `GPTBot`, to see whether the site turns AI crawlers away. With up to 10 redirects, that is at most 11 requests. The request does not come from an address of the crawler, so a site that admits only the verified crawler fails. |
| `ai-crawler-response-time` | Up to 5 pages of the run as `GPTBot`, one after another, to time how soon each answer begins. A page that is slow is asked again, up to 3 times in all, so a run sends at most 15 of these requests. Up to 2 redirects are followed each time, only on the origin of your site, which makes 45 at most. A page that `robots.txt` closes to `GPTBot` is not asked. The first request for the home page is the one that `bot-http-access` sends. Of the others only the headers are read. |
| `no-bot-interference` | Pages of the run again, up to 10 requests, one after another. It stops when the site turns them away. |
| `llms-txt-links-resolve` | The links in `llms.txt`, also on other hosts, for their status only |
| `sitemap`, `llms-txt-coverage` | The sitemaps that `robots.txt` names, also on other hosts |
| `developer-docs-linked` | Links of the home page to documentation, on your site or another host of your domain, such as `docs.example.com` |
| `https` | The `http` address of the home page, to see whether it leads to `https` |
| `agent-skills-index` | A few skills that the skills index names, also on other hosts, for their status only |
| `pricing-page`, `ai-catalog`, `a2a-agent-card` | The pricing page that the home page links to, the AI catalog that it names, and agent cards that the catalog names, also on other hosts |
| The rules about APIs, MCP servers and sign-in | The descriptions of your API and the MCP server cards that your files name, also on other hosts |

### Redirects

A page of the run is asked as it is, and the scanner follows up to 10 of its redirects, also to another host. The requests of `ai-crawler-response-time` are the exception, as the table above says. For every other page or file, it judges the first address too, and follows up to 5 redirects.

A redirect of any page is not followed into a sign-in or an act:

- One of the words of its path is that of a sign-in, such as `login`, `sso`, `oauth2` or `auth`, or of an act, such as `logout`, `delete`, `activate`, `verify` or `checkout`.
- Its query has a parameter that a sign-in uses, such as `client_id`, `state`, `code` or `token`.
- A redirect that changes only the scheme, `www.` or a closing slash is followed all the same.

`no-login-wall` warns of a page of the run that redirects to a sign-in, as the address alone shows the login. The other page rules do not judge it, but `redirects-are-simple` still warns when the redirect leads to another host name.

For a file, and for a page that is not one of the run, these hold as well:

- The address is not [private](#private-addresses) and holds no user name or password.
- The [word test](#the-word-test) does not hold it back.
- When nothing on your site names the first address, such as `/robots.txt` or `/pricing`, a redirect to another domain is not followed. A redirect to `www.` or another subdomain is.

An address that does not qualify is not asked. What that means depends on who named the file:

- **A usual address, such as `/robots.txt`.** The file is absent when the redirect leads to a sign-in, or to the same place as that of an address that does not exist. Many sites send every unknown address there. The rule then judges the site as one without the file, which can be a failure.
- **Any other case.** The file counts as not read. The rule is skipped or warns, with the reason, and never fails for that.

## Operations of your API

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
- Outside the paid group: neither the document nor `/openapi.json` describes it as paid. When `/openapi.json` cannot be read, no operation of another document is asked. The document asks for no sign-in and no request body, does not mark it as deprecated, and states a success response. All its servers are on that origin, and every part of its description can be read.
- In the paid group: `/openapi.json` asks for no sign-in for it. A security scheme that is the payment itself is no sign-in: the HTTP scheme `Payment`, or an API key in the header `X-PAYMENT` or `PAYMENT-SIGNATURE`. A requirement that names another scheme beside it is one. The operation is not under an API address that your ACP or UCP file names, and neither file is there but unreadable.

So only the last three rules ask an operation that is described as paid. A document that names no server stands for the host that it was read from. When that is not your site, no operation is asked. A rule that only other operations could decide is skipped, and the report says why.

## The word test

For an operation, an MCP server or a file, an address is not asked when it holds a word of buying, paying, subscribing, signing in or changing something, such as `cart`, `order`, `add` or `cancel`. The words are English and from several other European languages. Most also match within a longer word, such as `/address`. An address with a query, a path template or a character outside ASCII is not asked either.

| Asked only after this test, also after a redirect | What is read for the words |
| --- | --- |
| Operations of your API | The address, the `operationId` and the `summary` |
| MCP servers | The address |
| Files that your site names: AI catalog, MCP server cards, agent cards, API descriptions, skills, sitemaps and linked `llms` files | The address with its query, which is allowed. The name of the file is not read when it is a usual one of its kind, such as `openapi.json`, `sitemap-orders.xml` or `SKILL.md`. The folders before it are, so `/cart/add/openapi.json` is held back. A sitemap on your own site that `robots.txt` or another sitemap names is always asked when its address ends in `.xml` or `.txt` and has no query, such as `/sitemaps/orders.xml`. |
| Files at usual addresses, and the question and the search | The same, for the address of a redirect. The first address is the scanner's own. |
| Pages that the scanner finds by a link, also in `llms.txt` | The start of the last part of the path, for an act on an account: `logout`, `logoff`, `signout`, `signoff`, `delete`, `remove`, `unsubscribe`, `deactivate`, `activate`, `confirm` or `verify`, alone or before `account`, `email`, `user`, `me` or `subscription`. The names of the parameters too, for those of a sign-in. When the address has a query, also each part of the path and the query, for an act on its own such as `cart`, `add`, `transfer` or `logout`. So `/logout`, `/account/delete`, `/verify-email`, `?client_id=1`, `/cart/add?id=1` and `?action=logout` are held back. `/login`, `/docs/authorization` and `/blog/how-to-verify-email` are not. A [redirect](#redirects) has a stricter test. |
| The text file that `agent_auth.skill` names in OAuth metadata | The folder of the address |

A sitemap that an index names and that is held back is left out, with a line in the run log. The scanner is unavailable for that only when there is no other page to scan.

A page that is held back is left out and counted with its reason. It never fails a rule. The pages of `urls`, `pages.list` and `pages.sitemap` are not put to this test, as you chose them. Nor are the usual addresses, such as `/docs` and `/about`, which are the scanner's own. Sign-in metadata has a [stricter rule](#sign-in-metadata).

> [!IMPORTANT]
> The word test is a precaution and not a guarantee. If a `GET` of your API changes something or costs money, [exclude the rules](../README.md#stop-a-kind-of-request) that ask your API.

## MCP servers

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

## Sign-in metadata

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

## A question and a search

With the `content`, `docs` or `all` profile, two rules use a service of your site:

- `nlweb-ask` sends one `GET` to `/ask` with the question `What is this site about?`. The answer can cost money on a site that answers with a language model.
- `agent-search` sends one `GET` to `/.well-known/search` for a word from the title of the home page.

## DNS questions

`dns-aid` asks for `SVCB` and `TXT` records under `_agents` of the first 5 hosts in `dns`. For a host that starts with `www.` it also asks for those of the host without it. When there is a record, it asks for one of `_rollcall-none.<host>`, a name that does not exist, to tell the record from a wildcard. That is up to 32 questions for each host. The questions go to the resolver of the machine that runs the scan, which can pass them on. Each has 5 seconds for each of at most 2 servers. When a host has no such record, one more question, for `cloudflare.com`, shows whether the resolver passes on this kind of record. When it does not, the check is an error.

When your site is public, the scanner also looks up the address of [each host that it asks](#private-addresses), as every program does that connects to it.

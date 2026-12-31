// A tool can be described on a page that this check does not read, so a site
// without one never fails.
import { poppy } from '../own/agent-files.ts';
import { apiSite, notRead } from '../own/api.ts';
import { cut, homeIfPage, unfollowedOf, type Check, type Failed, type SiteContext } from '../own/check.ts';
import { pageLinks } from '../own/links.ts';
import { linksOf, readMarkdown } from '../own/markdown.ts';
import { mcpServers, noServer, type McpServer } from '../own/mcp.ts';
import { authFile } from '../own/oauth.ts';
import { readLlmsTxt } from './llms-txt.ts';
import { codeText, lineAt, pipedDownload } from './sdk-or-cli.ts';

const GAP = '[ \\t\\xa0]+';
const FLAGS = `(?:${GAP}-[\\w-]+)*`;
// each runs or installs a tool; `go install` names a module, so that a sentence with these words does not count
const COMMAND = new RegExp('(?<![\\p{L}\\p{N}_-])(?:(?:' + [
  'npx', 'pnpm dlx', 'bunx', 'uvx', 'pipx run', '(?:brew|winget|cargo|pipx) install', 'uv tool install',
].join('|').replaceAll(' ', GAP) + `)${FLAGS}${GAP}[\\w@]`
  + `|go${GAP}install${GAP}[\\w-]+\\.[a-z]+/\\S`
  + `|npm${GAP}(?:install|i)(?=[^\\n]{0,200}[ \\t\\xa0](?:-g|--global)(?![\\w-]))[ \\t\\xa0])`, 'u');
const NAMED = /(?<![\p{L}\p{N}])(?:cli|command[ -]line)(?![\p{L}\p{N}])/iu;

interface Source { url: string; text: string; links: Array<{ address: string; text: string }> }

function toolIn({ url, text, links }: Source): string | null {
  const at = COMMAND.exec(text)?.index;
  const command = at === undefined ? pipedDownload(text) : lineAt(text, at);
  if (command !== null) return `${cut(url)} shows a command-line tool: ${command}`;
  const link = links.find((each) => NAMED.test(each.text));
  return link === undefined ? null : `${cut(url)} links to a command-line tool: ${cut(link.address)}`;
}

async function homeSource(ctx: SiteContext): Promise<Source | null> {
  const home = await homeIfPage(ctx);
  if (home === null) return null;
  const { url, root } = home;
  const links = pageLinks(root, new URL(url)).pages.map((link) => ({ address: link.url.href, text: link.text }));
  return { url, text: codeText(root), links };
}

async function llmsSource(ctx: SiteContext): Promise<Source | null> {
  const { finalUrl, body, why } = await readLlmsTxt(ctx);
  return why === null ? { url: finalUrl, text: body, links: linksOf(readMarkdown(body)) } : null;
}

const named = ({ from, held, noCard }: McpServer): string => `${from} names an MCP server: ${held?.why ?? noCard!.why}`;

export const agentTaskAccess: Check = {
  rule: 'agent-task-access',
  judges: 'site',
  async run(ctx) {
    const survey = await mcpServers(ctx);
    const { servers, failed: unread } = survey;
    const server = servers.find(({ endpoint, card }) => endpoint !== null || card !== null);
    if (server !== undefined) {
      const { endpoint, card } = server;
      return {
        status: 'pass',
        message: `the site has an MCP server${endpoint === null ? `, named in ${cut(card!.url)}` : ` at ${cut(endpoint)}`}`,
      };
    }
    let failed: Failed = unread;
    for (const source of await Promise.allSettled([homeSource(ctx), llmsSource(ctx)])) {
      if (source.status === 'rejected') {
        failed ??= { error: source.reason as unknown };
        continue;
      }
      const tool = source.value === null ? null : toolIn(source.value);
      if (tool !== null) return { status: 'pass', message: tool };
    }
    // what follows says that the site has neither
    if (failed !== null) throw failed.error;
    if (survey.doubtful !== null) return { status: 'skip', message: noServer(survey) };
    // a site whose home page leads to a sign-in is judged by its other files
    if (await homeIfPage(ctx) === null && unfollowedOf(await ctx.fetcher.get(ctx.site)) === null) {
      return { status: 'skip', message: `${ctx.site} is not a web page, and no MCP server or command-line tool was found elsewhere` };
    }

    const [api, auth, file] = [await apiSite(ctx), await authFile(ctx, new URL('/auth.md', ctx.site).href), await poppy(ctx)];
    const sign = servers.length > 0 ? named(servers[0]!)
      : api.sign?.strong ? api.sign.why
        : 'url' in auth ? `${auth.url} is served`
          : 'none' in file ? null : `${file.url} is served`;
    if (sign !== null) {
      return { status: 'warn', message: `no MCP server and no command-line tool was found on the home page or in llms.txt, but ${sign}` };
    }
    if (api.failed !== null) throw notRead(api.failed);
    return {
      status: 'skip',
      message: 'the site shows no sign that it expects agents to act: no MCP server, command-line tool, API, auth.md or poppy.json',
    };
  },
};

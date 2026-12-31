// The one check whose question is the opening exchange itself. A server that
// asks for sign-in cannot be judged by a caller that has no account with it.
import { cut, type Check, type Finding, type SiteContext } from '../own/check.ts';
import { askMcp, mcpServers, type McpServer } from '../own/mcp.ts';

// the worst first; a server that could not be read comes after a fail
const ORDER = ['fail', 'error', 'warn', 'pass', 'skip'] as const;
type Verdict = Finding | { status: 'error'; error: unknown };

async function judged(ctx: SiteContext, { endpoint, transport, card, noCard, held }: McpServer): Promise<Finding> {
  if (endpoint === null) {
    const why = held?.why ?? noCard?.why ?? `the card at ${cut(card!.url)} names none`;
    return { status: 'skip', message: `no endpoint to ask: ${why}` };
  }
  const at = cut(endpoint);
  if (transport === 'sse') return { status: 'warn', message: `${at} uses the retired SSE transport, which is not asked` };
  const answer = await askMcp(ctx, endpoint);
  switch (answer.kind) {
    case 'tools':
      return answer.count === 0 ? { status: 'warn', message: `${at} lists no tools` }
        : { status: 'pass', message: `${at} lists ${answer.count} ${answer.count === 1 ? 'tool' : 'tools'}` };
    case 'sign-in':
      return answer.challenge === ''
        ? { status: 'warn', message: `${at} answered 401 without a WWW-Authenticate header, so a client cannot learn how to sign in` }
        : { status: 'skip', message: `${at} asks for sign-in, so its tools cannot be seen` };
    default:
      return { status: answer.kind === 'no-server' ? 'fail' : 'warn', message: `${at} ${answer.why}` };
  }
}

export const mcpServerResponds: Check = {
  rule: 'mcp-server-responds',
  judges: 'site',
  async run(ctx) {
    const { servers, failed } = await mcpServers(ctx);
    const verdicts = await Promise.all(servers.map((server): Promise<Verdict> =>
      judged(ctx, server).catch((error: unknown) => ({ status: 'error', error }))));
    const worst = ORDER.flatMap((status) => verdicts.filter((verdict) => verdict.status === status))[0];
    if (worst === undefined) {
      if (failed !== null) throw failed.error;
      return { status: 'skip', message: 'the site shows no sign of an MCP server' };
    }
    if ('error' in worst) throw worst.error;
    return worst;
  },
};

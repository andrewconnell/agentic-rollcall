// The one check whose question is the opening exchange itself. A server that
// asks for sign-in cannot be judged by a caller that has no account with it.
import { cut, worstOf, type Check, type Finding, type SiteContext } from '../own/check.ts';
import { askMcp, mcpServers, noServer, type McpServer } from '../own/mcp.ts';

async function judged(ctx: SiteContext, { endpoint, transport, card, noCard, held }: McpServer): Promise<Finding> {
  if (endpoint === null) {
    const why = held?.why ?? noCard?.why ?? `the card at ${cut(card!.url)} names none`;
    return { status: 'skip', message: `no endpoint to ask: ${why}` };
  }
  const at = cut(endpoint);
  const retired: Finding = { status: 'warn', message: `${at} uses the retired SSE transport` };
  if (transport === 'sse') return retired;
  const answer = await askMcp(ctx, endpoint);
  switch (answer.kind) {
    case 'tools':
      return answer.count === 0 ? { status: 'warn', message: `${at} lists no tools` }
        : { status: 'pass', message: `${at} lists ${answer.count} ${answer.count === 1 ? 'tool' : 'tools'}` };
    case 'sign-in':
      return answer.challenge === ''
        ? { status: 'warn', message: `${at} answered 401 without a WWW-Authenticate header, so a client cannot learn how to sign in` }
        : { status: 'skip', message: `${at} asks for sign-in, so its tools cannot be seen` };
    case 'sse':
      return retired;
    case 'not-asked':
      return { status: 'skip', message: `${at} ${answer.why}` };
    default:
      return { status: answer.kind === 'no-server' ? 'fail' : 'warn', message: `${at} ${answer.why}` };
  }
}

export const mcpServerResponds: Check = {
  rule: 'mcp-server-responds',
  judges: 'site',
  async run(ctx) {
    const survey = await mcpServers(ctx);
    const { servers, failed } = survey;
    const worst = await worstOf(servers.map((server) => judged(ctx, server)));
    if (worst === undefined) {
      if (failed !== null) throw failed.error;
      return { status: 'skip', message: noServer(survey) };
    }
    return worst;
  },
};

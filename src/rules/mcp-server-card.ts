import { cut, type Check } from '../own/check.ts';
import { mcpServers, noServer } from '../own/mcp.ts';

export const mcpServerCard: Check = {
  rule: 'mcp-server-card',
  judges: 'site',
  async run(ctx) {
    const survey = await mcpServers(ctx);
    const { servers, failed, unasked } = survey;
    const cards = servers.flatMap(({ card }) => (card === null ? [] : [card]));
    const without = servers.flatMap(({ endpoint, from, noCard }) => (noCard === null ? []
      : [{ sure: noCard.sure, text: `${endpoint === null ? `A server in ${from}` : cut(endpoint)}: ${noCard.why}` }]));
    const lacking = without.find(({ sure }) => sure);
    if (cards.length > 0 && lacking === undefined) {
      const at = cut(cards[0]!.url);
      return {
        status: 'pass',
        message: cards.length === 1 ? `the MCP server has a card at ${at}` : `${cards.length} MCP servers have a card, the first at ${at}`,
      };
    }
    // what follows says that something is absent
    if (failed !== null) throw failed.error;
    if (without.length === 0) return { status: 'skip', message: noServer(survey) };
    if (lacking === undefined) return { status: 'skip', message: `no card could be judged. ${without[0]!.text}` };
    if (cards.length > 0) {
      return { status: 'warn', message: `${cards.length} of ${servers.length} MCP servers ${cards.length === 1 ? 'has' : 'have'} a card. ${lacking.text}` };
    }
    // a server whose card was not asked may have one, and so may a file that was not
    return { status: !unasked && without.every(({ sure }) => sure) ? 'fail' : 'warn', message: `no MCP server has a card. ${lacking.text}` };
  },
};

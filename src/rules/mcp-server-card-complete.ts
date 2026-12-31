// The final form of the card leaves tools and capabilities out on purpose, so
// the description is all that says what a server can do.
import { isObject } from '../adapters/shared.ts';
import { cut, type Check, type SiteContext } from '../own/check.ts';
import { askMcp, mcpServers, nameOf, noServer, placeOfCard, type McpCard, type McpServer } from '../own/mcp.ts';

type Json = Record<string, unknown>;

const isText = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '';
const holds = (value: unknown): boolean => value !== undefined && value !== null && value !== false && value !== ''
  && !(typeof value === 'object' && Object.keys(value).length === 0);

const says = (card: Json, member: string): boolean =>
  isText(card[member]) || (isObject(card['serverInfo']) && isText(card['serverInfo'][member]));

const saysSignIn = (card: Json): boolean => ['authentication', 'auth', 'securitySchemes'].some((member) => holds(card[member]))
  || (Array.isArray(card['remotes']) && card['remotes'].some((remote: unknown) =>
    isObject(remote) && (holds(remote['headers']) || holds(remote['variables']))));

// whether the server turns away a caller without telling it, or its card telling it, where to sign in
async function hidesSignIn(ctx: SiteContext, { endpoint, transport }: McpServer, card: Json): Promise<boolean> {
  if (endpoint === null || transport === 'sse' || saysSignIn(card)) return false;
  try {
    const answer = await askMcp(ctx, endpoint);
    // a client follows this parameter to the sign-in
    return answer.kind === 'sign-in' && !/resource_metadata/i.test(answer.challenge);
  } catch {
    return false;           // mcp-server-responds reports it
  }
}

async function gapsOf(ctx: SiteContext, server: McpServer, card: McpCard): Promise<{ fails: boolean; gaps: string[] }> {
  const place = placeOfCard(ctx, card);
  const lacks = [
    ...(nameOf(card.value) === null ? ['no name'] : []), ...(place === null ? ['no endpoint'] : []),
  ];
  const fails = lacks.length > 0;
  for (const member of ['version', 'description']) if (!says(card.value, member)) lacks.push(`no ${member}`);
  const gaps = lacks.length === 0 ? [] : [`has ${lacks.join(' and ')}`];
  if (place?.held?.fault) gaps.push(`names an endpoint of no use: ${place.held.why}`);
  if (await hidesSignIn(ctx, server, card.value)) gaps.push('does not say how to sign in, which the server asks for');
  return { fails, gaps };
}

export const mcpServerCardComplete: Check = {
  rule: 'mcp-server-card-complete',
  judges: 'site',
  async run(ctx) {
    const survey = await mcpServers(ctx);
    const { servers, failed } = survey;
    const read = await Promise.all(servers.flatMap((server) => (server.card === null ? []
      : [gapsOf(ctx, server, server.card).then((found) => ({ ...found, at: cut(server.card!.url) }))])));
    if (read.length === 0) {
      if (failed !== null) throw failed.error;
      return {
        status: 'skip',
        message: servers.length === 0 ? noServer(survey) : 'no MCP server of the site has a card',
      };
    }
    const worst = read.find(({ fails }) => fails) ?? read.find(({ gaps }) => gaps.length > 0);
    if (worst !== undefined) {
      return { status: worst.fails ? 'fail' : 'warn', message: `the card at ${worst.at} ${worst.gaps.join('; it ')}` };
    }
    const { at } = read[0]!;
    return {
      status: 'pass',
      message: read.length === 1 ? `the card at ${at} is complete` : `the cards of ${read.length} MCP servers are complete, the first at ${at}`,
    };
  },
};

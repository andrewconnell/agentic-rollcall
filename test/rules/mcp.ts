// MCP servers of both generations, as canned answers.
import type { Answer, Asked, Canned, Sent } from './context.ts';

export const NOW = '2026-07-28';
export const CARD_TYPE = 'application/mcp-server-card+json';

export const json = (value: unknown, over: Partial<Answer> = {}): Answer =>
  ({ body: JSON.stringify(value), type: 'application/json', ...over });
export const html = (body: string): Answer => ({ body: `<!doctype html><html><body>${body}</body></html>`, type: 'text/html' });

const list = (count: number) => ({ tools: Array.from({ length: count }, (_, index) => ({ name: `t${index}` })) });
const rpc = (id: unknown, result: unknown) => ({ jsonrpc: '2.0', id, result });
export const rpcError = (id: unknown, code: number, data?: unknown) =>
  ({ jsonrpc: '2.0', id, error: { code, message: 'No such thing', data } });

/** A value as an event stream that says something else first, and stays open. */
export const stream = (value: unknown, over: Partial<Answer> = {}): Answer => ({
  body: `: hi\n\nevent: message\ndata: {"jsonrpc":"2.0","method":"notifications/message"}\n\ndata: not JSON\n\ndata: ${JSON.stringify(value)}\n\n`,
  type: 'text/event-stream', open: true, ...over,
});

type Method = 'server/discover' | 'initialize' | 'notifications/initialized' | 'tools/list';
type Reply = Answer | Error | ((id: unknown, headers: Headers) => Answer | Error);

/** A server that answers each method as given, a GET with 405 and any other method with 400. */
export function speaks(replies: Partial<Record<Method, Reply>>): Canned {
  return (_, headers, { method, body }: Asked) => {
    if (method !== 'POST') return { status: 405 };
    const message = JSON.parse(body) as { id?: unknown; method: Method };
    const reply = replies[message.method] ?? { status: 400 };
    return typeof reply === 'function' ? reply(message.id, headers) : reply;
  };
}

export const discovery = (over: object = {}): Reply => (id) =>
  json(rpc(id, { supportedVersions: [NOW], capabilities: { tools: {} }, ...over }));
export const tools = (count: number): Reply => (id) => json(rpc(id, list(count)));
export const opening = (over: object = {}, headers: Record<string, string> = {}): Reply => (id) =>
  json(rpc(id, { protocolVersion: '2025-06-18', capabilities: { tools: {} }, ...over }), { headers });

/** A server of the current revision, which has no `initialize`. */
export const current = (count = 2): Canned => speaks({ 'server/discover': discovery(), 'tools/list': tools(count) });
/** A server of the older revisions. */
export const older = (count = 2): Canned =>
  speaks({ initialize: opening(), 'notifications/initialized': { status: 202 }, 'tools/list': tools(count) });
/** A server that turns away a caller without credentials. */
export const gate = (challenge?: string): Canned => () =>
  ({ status: 401, ...(challenge === undefined ? {} : { headers: { 'www-authenticate': challenge } }) });

export const card = (over: object = {}) => ({
  $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
  name: 'test.a/shop', version: '1.0.0', description: 'Finds shoes.',
  remotes: [{ type: 'streamable-http', url: 'https://a.test/mcp' }], ...over,
});
export const catalog = (...entries: object[]): Answer => json({
  specVersion: '1.0', entries: entries.map((entry, index) => ({ identifier: `e${index}`, type: CARD_TYPE, ...entry })),
});
export const poppyWith = (...urls: string[]): Answer =>
  json({ protocol_version: '1.0', apis: urls.map((url) => ({ type: 'mcp', url })) });

export const WELL_KNOWN = '/.well-known/mcp/server-card.json';
export const CATALOG = '/.well-known/ai-catalog.json';
export const POPPY = '/.well-known/poppy.json';

export const postsOf = (sent: Sent[]): Sent[] => sent.filter(({ method }) => method === 'POST');
export const methodsOf = (sent: Sent[]): string[] =>
  postsOf(sent).map(({ body }) => (JSON.parse(String(body)) as { method: string }).method);

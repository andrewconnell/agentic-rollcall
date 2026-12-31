import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned, type World } from './context.ts';
import { card, catalog, CATALOG, current, gate, html, json, older, opening, POPPY, poppyWith, speaks, tools, WELL_KNOWN } from './mcp.ts';

const AT = `${SITE}mcp`;
const run = (files: Record<string, Canned>, world: World = {}) =>
  judge('mcp-server-responds', { '/': html('Hi'), ...files }, undefined, undefined, world);
const one = (server: Canned) => run({ [WELL_KNOWN]: json(card()), '/mcp': server });
const BEARER = 'Bearer resource_metadata="https://a.test/r"';

describe('mcp-server-responds', () => {
  it('passes a server of either generation that lists a tool', async () => {
    await expect(one(current())).resolves.toEqual({ status: 'pass', message: `${AT} lists 2 tools` });
    await expect(one(older(1))).resolves.toEqual({ status: 'pass', message: `${AT} lists 1 tool` });
  });

  it('warns about a list that is empty or missing, and about an unclear answer', async () => {
    await expect(one(current(0))).resolves.toEqual({ status: 'warn', message: `${AT} lists no tools` });
    await expect(one(speaks({ initialize: opening({ capabilities: {} }) }))).resolves
      .toEqual({ status: 'warn', message: `${AT} does not say that it has tools` });
    await expect(one({ status: 403 })).resolves.toEqual({ status: 'warn', message: `${AT} answered initialize with 403` });
  });

  it('warns about the retired transport without asking it', async () => {
    await expect(run({ [WELL_KNOWN]: json(card({ remotes: [{ type: 'sse', url: '/mcp' }] })), '/mcp': new Error('asked') })).resolves
      .toEqual({ status: 'warn', message: `${AT} uses the retired SSE transport` });
    await expect(one((_, __, { method }) => (method === 'GET' ? { type: 'text/event-stream' } : { status: 405 }))).resolves
      .toEqual({ status: 'warn', message: `${AT} uses the retired SSE transport` });
  });

  it('skips a server that sends the scanner to an address that it does not ask', async () => {
    await expect(one({ status: 307, headers: { location: '/cart/add' } })).resolves
      .toMatchObject({ status: 'skip', message: expect.stringContaining(`${AT} redirects to an address that Rollcall does not ask`) });
    await expect(one({ status: 307, headers: { location: 'https://b.test/' } })).resolves.toHaveProperty('status', 'warn');
  });

  it('does not judge a server that asks for sign-in, but wants a challenge', async () => {
    await expect(one(gate(BEARER))).resolves
      .toEqual({ status: 'skip', message: `${AT} asks for sign-in, so its tools cannot be seen` });
    await expect(one(gate())).resolves
      .toEqual({ status: 'warn', message: `${AT} answered 401 without a WWW-Authenticate header, so a client cannot learn how to sign in` });
  });

  it('fails an advertised address that is no server', async () => {
    await expect(one({ status: 404 })).resolves.toEqual({ status: 'fail', message: `${AT} answered initialize with 404` });
    await expect(one(html('MCP'))).resolves.toEqual({ status: 'fail', message: `${AT} answered initialize with a web page` });
  });

  it('gives no verdict when the server is busy or fails', async () => {
    await expect(one({ status: 429 })).rejects.toThrow('429');
    await expect(one({ status: 500 })).rejects.toThrow('500');
  });

  it('gives the worst verdict of several servers', async () => {
    const both = (b: Canned, c: Canned = current()) =>
      run({ [POPPY]: poppyWith('/mcp', '/b', '/c'), '/mcp': current(), '/b': b, '/c': c });
    await expect(both(gate(BEARER))).resolves.toEqual({ status: 'pass', message: `${AT} lists 2 tools` });
    await expect(both(current(0))).resolves.toMatchObject({ status: 'warn', message: `${SITE}b lists no tools` });
    await expect(both(current(0), { status: 500 })).rejects.toThrow('500');
    await expect(both({ status: 500 }, { status: 404 })).resolves.toMatchObject({ status: 'fail' });
  });

  it('skips a site without a sign of a server, also one that answers every address the same', async () => {
    const none = { status: 'skip', message: 'the site shows no sign of an MCP server' };
    await expect(run({})).resolves.toEqual(none);
    for (const rule of ['mcp-server-responds', 'mcp-server-card', 'mcp-server-card-complete']) {
      await expect(judge(rule, { '/': json({ name: 'an API' }) }), rule).resolves.toEqual(none);
    }
    for (const rest of [html('<a href="/mcp">MCP</a>'), json({ ok: true })]) {
      for (const rule of ['mcp-server-responds', 'mcp-server-card', 'mcp-server-card-complete']) {
        const found = await judge(rule, { '/': html('<a href="/mcp">MCP</a>') }, undefined, undefined, { rest });
        expect(found.status, rule).toBe('skip');
      }
    }
    await expect(run({ '/': html('<a href="/mcp">MCP</a>'), '/mcp': html('What MCP is') })).resolves.toEqual(none);
  });

  it('skips a server whose address is not known or not asked', async () => {
    await expect(run({ [CATALOG]: catalog({ url: '/gone' }) })).resolves
      .toEqual({ status: 'skip', message: `no endpoint to ask: ${SITE}gone answered 404` });
    await expect(run({ [POPPY]: poppyWith('http://localhost:3000/mcp') })).resolves
      .toEqual({ status: 'skip', message: 'no endpoint to ask: http://localhost:3000/mcp is not a public http(s) address' });
    await expect(run({ [WELL_KNOWN]: json(card({ remotes: [] })) })).resolves
      .toEqual({ status: 'skip', message: `no endpoint to ask: the card at ${SITE}.well-known/mcp/server-card.json names none` });
  });

  it('gives no verdict on absence when something could not be read', async () => {
    await expect(run({ [POPPY]: { status: 500 } })).rejects.toThrow('500');
    await expect(run({ [POPPY]: { status: 500 }, [WELL_KNOWN]: json(card()), '/mcp': older() })).resolves.toHaveProperty('status', 'pass');
  });

  it('judges a local server of a local site', async () => {
    const site = 'http://localhost:3000/';
    await expect(judge('mcp-server-responds', {
      [site]: html('Hi'), [`${site}.well-known/mcp.json`]: json(card({ remotes: [{ url: '/mcp' }] })),
      [`${site}mcp`]: speaks({ initialize: opening(), 'tools/list': tools(1) }),
    }, site)).resolves.toMatchObject({ status: 'pass' });
  });
});

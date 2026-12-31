import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned } from './context.ts';
import { card, catalog, CATALOG, current, gate, html, json, POPPY, poppyWith, WELL_KNOWN } from './mcp.ts';

const AT = `${SITE}.well-known/mcp/server-card.json`;
const run = (files: Record<string, Canned>) => judge('mcp-server-card-complete', { '/': html('Hi'), ...files });
const one = (over: object, server: Canned = current()) => run({ [WELL_KNOWN]: json(card(over)), '/mcp': server });

describe('mcp-server-card-complete', () => {
  it('passes a complete card, also in the older form', async () => {
    await expect(one({})).resolves.toEqual({ status: 'pass', message: `the card at ${AT} is complete` });
    await expect(run({
      [WELL_KNOWN]: json({
        serverInfo: { name: 'shop', version: '1', description: 'Finds shoes.' }, transport: { type: 'streamable-http', endpoint: '/mcp' },
      }),
      '/mcp': current(),
    })).resolves.toHaveProperty('status', 'pass');
    await expect(run({ [CATALOG]: catalog({ data: card() }, { data: card({ remotes: [{ url: '/b' }] }) }) })).resolves
      .toEqual({ status: 'pass', message: `the cards of 2 MCP servers are complete, the first at ${SITE}.well-known/ai-catalog.json` });
  });

  it('warns about a version or description that is missing', async () => {
    await expect(one({ version: undefined, description: ' ' })).resolves
      .toEqual({ status: 'warn', message: `the card at ${AT} has no version and no description` });
  });

  it('warns about an endpoint that no client can ask, and not about one that needs a value', async () => {
    await expect(one({ remotes: [{ url: 'http://localhost:3000/mcp' }] })).resolves
      .toEqual({ status: 'warn', message: `the card at ${AT} names an endpoint of no use: http://localhost:3000/mcp is not a public http(s) address` });
    await expect(one({ remotes: [{ url: 'https://{tenant}.b.test/mcp' }] })).resolves.toHaveProperty('status', 'pass');
  });

  it('fails a card without a name or an endpoint', async () => {
    await expect(one({ name: undefined, remotes: undefined })).resolves
      .toEqual({ status: 'fail', message: `the card at ${AT} has no name and no endpoint` });
    await expect(one({ name: undefined, version: undefined })).resolves
      .toEqual({ status: 'fail', message: `the card at ${AT} has no name and no version` });
  });

  it('judges the card itself where the endpoint is known from another file', async () => {
    await expect(run({ [POPPY]: poppyWith('/mcp'), '/mcp/server-card': json(card({ remotes: [] })), '/mcp': current() })).resolves
      .toEqual({ status: 'fail', message: `the card at ${SITE}mcp/server-card has no endpoint` });
  });

  it('asks for sign-in details only of a server that wants them', async () => {
    const gap = { status: 'warn', message: `the card at ${AT} does not say how to sign in, which the server asks for` };
    await expect(one({}, gate('Bearer'))).resolves.toEqual(gap);
    await expect(one({ authentication: null, remotes: [1, { url: '/mcp', headers: [], variables: {} }] }, gate())).resolves.toEqual(gap);
    for (const over of [
      { authentication: { required: true } }, { auth: 'oauth' }, { securitySchemes: { a: {} } },
      { remotes: [{ url: '/mcp', headers: [{ name: 'Authorization' }] }] }, { remotes: [{ url: '/mcp', variables: { key: {} } }] },
    ]) await expect(one(over, gate('Bearer')), JSON.stringify(over)).resolves.toHaveProperty('status', 'pass');
    await expect(one({}, gate('Bearer resource_metadata="https://a.test/r"'))).resolves.toHaveProperty('status', 'pass');
  });

  it('leaves sign-in out when the server cannot be asked', async () => {
    await expect(one({}, { status: 500 })).resolves.toHaveProperty('status', 'pass');
    await expect(one({ remotes: [{ type: 'sse', url: '/mcp' }] }, gate('Bearer'))).resolves.toHaveProperty('status', 'pass');
  });

  it('gives the worst verdict of several cards', async () => {
    await expect(run({ [CATALOG]: catalog({ data: card({ version: 1 }) }, { data: card({ name: 1, remotes: [{ url: '/b' }] }) }) })).resolves
      .toMatchObject({ status: 'fail', message: expect.stringContaining('has no name') });
  });

  it('skips a site without a card', async () => {
    await expect(run({})).resolves.toEqual({ status: 'skip', message: 'the site shows no sign of an MCP server' });
    await expect(run({ [POPPY]: poppyWith('/mcp') })).resolves.toEqual({ status: 'skip', message: 'no MCP server of the site has a card' });
    await expect(run({ [POPPY]: { status: 500 } })).rejects.toThrow('500');
  });
});

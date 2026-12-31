import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned } from './context.ts';
import { card, catalog, CATALOG, html, json, POPPY, poppyWith, WELL_KNOWN } from './mcp.ts';

const run = (files: Record<string, Canned>) => judge('mcp-server-card', { '/': html('Hi'), ...files });

describe('mcp-server-card', () => {
  it('passes when every server has a card', async () => {
    await expect(run({ [WELL_KNOWN]: json(card()) })).resolves
      .toEqual({ status: 'pass', message: `the MCP server has a card at ${SITE}.well-known/mcp/server-card.json` });
    await expect(run({ [POPPY]: poppyWith('/a', '/b'), '/a/server-card': json(card()), '/b/server-card': json(card()) })).resolves
      .toEqual({ status: 'pass', message: `2 MCP servers have a card, the first at ${SITE}a/server-card` });
  });

  it('warns when only some have one', async () => {
    await expect(run({ [POPPY]: poppyWith('/a', '/b'), '/b/server-card': json(card()) })).resolves.toEqual({
      status: 'warn', message: `1 of 2 MCP servers has a card. ${SITE}a: ${SITE}a/server-card answered 404, and no other card names this server`,
    });
    await expect(run({ [POPPY]: poppyWith('/a', '/b', '/c'), '/b/server-card': json(card()), '/c/server-card': json(card()) })).resolves
      .toHaveProperty('message', expect.stringMatching(/^2 of 3 MCP servers have a card\. /));
  });

  it('fails when none has, and says where it looked', async () => {
    await expect(run({ [POPPY]: poppyWith('/a') })).resolves.toEqual({
      status: 'fail', message: `no MCP server has a card. ${SITE}a: ${SITE}a/server-card answered 404, and no other card names this server`,
    });
    await expect(run({ [CATALOG]: catalog({ url: '/gone' }) })).resolves
      .toEqual({ status: 'fail', message: `no MCP server has a card. A server in the AI catalog: ${SITE}gone answered 404` });
  });

  it('does not hold a card against the site that Rollcall did not ask for', async () => {
    await expect(run({ [CATALOG]: catalog({ url: '/cart/card' }) })).resolves
      .toMatchObject({ status: 'skip', message: expect.stringContaining(`${SITE}cart/card was not asked`) });
    await expect(run({ [CATALOG]: catalog({ url: '/cart/card' }, { data: card() }) })).resolves
      .toEqual({ status: 'pass', message: `the MCP server has a card at ${SITE}.well-known/ai-catalog.json` });
    await expect(run({ [CATALOG]: catalog({ url: '/cart/card' }, { url: '/gone' }) })).resolves.toHaveProperty('status', 'warn');
  });

  it('skips a site without a server', async () => {
    await expect(run({})).resolves.toEqual({ status: 'skip', message: 'the site shows no sign of an MCP server' });
  });

  it('gives no verdict on absence when something could not be read', async () => {
    await expect(run({ [CATALOG]: { status: 500 } })).rejects.toThrow('500');
    await expect(run({ [POPPY]: poppyWith('/a'), '/a/server-card': { status: 503 } })).rejects.toThrow('503');
    await expect(run({ [CATALOG]: { status: 500 }, [WELL_KNOWN]: json(card()) })).resolves.toHaveProperty('status', 'pass');
  });
});

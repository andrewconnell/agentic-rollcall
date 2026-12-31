import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned } from './context.ts';

const AT = `${SITE}.well-known/agent-card.json`;
const OLDER = `${SITE}.well-known/agent.json`;
const json = (value: unknown) => ({ body: JSON.stringify(value), type: 'application/json' });
const CARD = { name: 'A', description: 'd', version: '1', skills: [], supportedInterfaces: [{ url: 'https://a.test/a2a' }] };
const TYPE = 'application/a2a-agent-card+json';
const catalog = (...entries: unknown[]) => json({ specVersion: '1.0', entries });
const entry = (over: object) => ({ identifier: 'a', type: TYPE, ...over });
const POPPY = json({ protocol_version: '1.0', agent: { protocols: [{ type: 'A2A', endpoint: 'https://a.test/a2a' }] } });
const verdict = (files: Record<string, Canned>) => judge('a2a-agent-card', files);

describe('a2a-agent-card', () => {
  it('passes a card with every required member, also with the older url', async () => {
    const pass = { status: 'pass', message: `${AT} describes the agent` };
    await expect(verdict({ '/.well-known/agent-card.json': json(CARD) })).resolves.toEqual(pass);
    await expect(verdict({
      '/.well-known/agent-card.json': json({ ...CARD, supportedInterfaces: undefined, url: 'https://a.test/', more: 1 }),
    })).resolves.toEqual(pass);
  });

  it('warns of a card that lacks members', async () => {
    await expect(verdict({ '/.well-known/agent-card.json': json({ name: 'A', url: '' }) })).resolves.toEqual({
      status: 'warn', message: `${AT} lacks description, version, skills and an address`,
    });
    await expect(verdict({ '/.well-known/agent-card.json': json({ ...CARD, supportedInterfaces: [null, {}] }) }))
      .resolves.toEqual({ status: 'warn', message: `${AT} lacks an address` });
  });

  it('warns of a card only at the older address', async () => {
    await expect(verdict({ '/.well-known/agent.json': json(CARD) })).resolves.toEqual({
      status: 'warn', message: `the card is at ${OLDER}, not at /.well-known/agent-card.json`,
    });
    await expect(verdict({ '/.well-known/agent.json': json({ name: 'A', skills: [] }) })).resolves.toEqual({
      status: 'warn',
      message: `the card is at ${OLDER}, not at /.well-known/agent-card.json; it lacks description, version and an address`,
    });
  });

  it('warns of a card only where the catalog says, by url or inline', async () => {
    await expect(verdict({
      '/.well-known/ai-catalog.json': catalog(entry({ url: '/none.json' }), entry({ url: '/card.json' })),
      '/card.json': json(CARD),
    })).resolves.toEqual({
      status: 'warn', message: `the card is at ${SITE}card.json, not at /.well-known/agent-card.json`,
    });
    await expect(verdict({ '/.well-known/ai-catalog.json': catalog(entry({ data: CARD })) })).resolves.toEqual({
      status: 'warn', message: 'the card is inline in the AI catalog, not at /.well-known/agent-card.json',
    });
  });

  it.each([
    ['the AI catalog', { '/.well-known/ai-catalog.json': catalog(entry({ url: '/card.json' })) }, 'the AI catalog'],
    ['a catalog entry that must not be asked', {
      '/.well-known/ai-catalog.json': catalog(entry({ url: 'http://127.0.0.1/card' }), entry({ data: { ok: true } })),
    }, 'the AI catalog'],
    ['poppy.json', { '/.well-known/poppy.json': POPPY }, 'poppy.json'],
  ])('fails a site without a card that %s names an agent of', async (_, files, by) => {
    await expect(verdict(files)).resolves.toEqual({
      status: 'fail', message: `${by} names an A2A agent, but ${AT} answered 404`,
    });
  });

  it.each([
    ['nothing', {}],
    ['one JSON body for every address', Object.fromEntries(['/', AT, OLDER, '/.well-known/ai-catalog.json',
      '/.well-known/poppy.json'].map((path) => [path, json({ ok: true })]))],
    ['one shell for every address', Object.fromEntries(['/', AT, OLDER, '/.well-known/ai-catalog.json',
      '/.well-known/poppy.json'].map((path) => [path, { body: '<!doctype html><p>app</p>', type: 'text/html' }]))],
    ['a catalog and poppy.json without an A2A agent', {
      '/.well-known/ai-catalog.json': catalog(entry({ type: 'x/y', url: '/a' })),
      '/.well-known/poppy.json': json({ protocol_version: '1.0', agent: { protocols: [{ type: 'poppy' }, null] } }),
    }],
    ['a poppy.json whose agent has no list of protocols', {
      '/.well-known/poppy.json': json({ protocol_version: '1.0', agent: {} }),
    }],
  ])('skips %s', async (_, files) => {
    await expect(verdict(files as Record<string, Canned>)).resolves.toEqual({
      status: 'skip', message: expect.stringContaining('the site names no A2A agent') as string,
    });
  });

  it('gives no verdict that would rest on a file it could not read', async () => {
    await expect(verdict({ '/.well-known/agent-card.json': { status: 503 }, '/.well-known/agent.json': json(CARD) }))
      .rejects.toThrow('503');
    await expect(verdict({ '/.well-known/agent.json': { status: 503 } })).rejects.toThrow('503');
    await expect(verdict({ '/.well-known/ai-catalog.json': { status: 503 } })).rejects.toThrow('503');
    await expect(verdict({ '/.well-known/poppy.json': { status: 503 } })).rejects.toThrow('503');
    await expect(verdict({
      '/.well-known/ai-catalog.json': catalog(entry({ url: '/card.json' })), '/card.json': { status: 503 },
    })).rejects.toThrow('503');
    // the other file says enough
    await expect(verdict({ '/.well-known/ai-catalog.json': { status: 503 }, '/.well-known/poppy.json': POPPY }))
      .resolves.toHaveProperty('status', 'fail');
  });
});

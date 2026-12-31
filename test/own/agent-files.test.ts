import { describe, expect, it } from 'vitest';
import { aiCatalog, poppy, poppyApis } from '../../src/own/agent-files.ts';
import { NotReadError } from '../../src/own/files.ts';
import { context, SITE, type Canned } from '../rules/context.ts';

const AT = `${SITE}.well-known/ai-catalog.json`;
const json = (value: unknown) => ({ body: JSON.stringify(value), type: 'application/json' });
const html = (head: string) => ({ body: `<!doctype html><html><head>${head}</head><body>Hi</body></html>`, type: 'text/html' });
const LINKED = html('<link rel="ai-catalog" href="/cat.json">');
const read = (files: Record<string, Canned>) => aiCatalog(context(files).ctx);

describe('aiCatalog', () => {
  it('reads the entries, with the older name of the type and addresses made absolute', async () => {
    await expect(read({
      '/.well-known/ai-catalog.json': json({
        specVersion: '1.0',
        entries: [
          { identifier: 'a', type: 'x/y', url: '/a.json' },
          { identifier: 'b', mediaType: 'x/z', data: { n: 1 }, extra: true },
        ],
      }),
    })).resolves.toEqual({
      url: AT, finalUrl: AT, wellKnown: true, faults: [],
      entries: [
        { type: 'x/y', url: `${SITE}a.json`, data: null, fault: null },
        { type: 'x/z', url: null, data: { n: 1 }, fault: null },
      ],
    });
  });

  it('names what an entry and the document lack', async () => {
    const found = await read({
      '/.well-known/ai-catalog.json': json({
        entries: [null, {}, { identifier: 'c', type: 't', url: 'u', data: {} }, { identifier: 'd', type: 't', url: 'http://[' }],
      }),
    });
    expect(found).toMatchObject({
      faults: ['no specVersion'],
      entries: [
        { fault: 'is not an object' },
        { type: '', fault: 'has no identifier, no type and neither url nor data' },
        { fault: 'has both url and data' },
        { url: null, fault: 'has a url that cannot be read' },
      ],
    });
  });

  it('names one thing that an entry lacks', async () => {
    await expect(read({ '/.well-known/ai-catalog.json': json({ entries: [{ type: 't', url: '/a' }] }) }))
      .resolves.toMatchObject({ entries: [{ fault: 'has no identifier' }] });
  });

  it('reads only the first 200 entries', async () => {
    const found = await read({ '/.well-known/ai-catalog.json': json({ entries: Array(300).fill(1) }) });
    expect(found).toHaveProperty('entries.length', 200);
  });

  it('follows the link of the home page when the well-known file is no catalog', async () => {
    await expect(read({
      '/.well-known/ai-catalog.json': json({ ok: true }), '/': LINKED, '/cat.json': json({ entries: [] }),
    })).resolves.toMatchObject({ url: `${SITE}cat.json`, wellKnown: false });
  });

  it('follows a redirect to another site only for the file that the home page names', async () => {
    const away = { to: 'https://b.test/cat.json' };
    const there = { 'https://b.test/cat.json': json({ entries: [] }) };
    await expect(read({ '/.well-known/ai-catalog.json': away, ...there })).rejects
      .toThrow(new NotReadError(`${AT} redirects to https://b.test/cat.json, which was not followed: it is on another site`));
    await expect(read({ '/.well-known/ai-catalog.json': away, '/': LINKED, '/cat.json': json({ entries: [] }) })).resolves.toMatchObject({ url: `${SITE}cat.json` });
    await expect(read({ '/': LINKED, '/cat.json': away, ...there })).resolves.toMatchObject({ finalUrl: 'https://b.test/cat.json' });
  });

  it.each([
    ['no link', { '/': html('') }, `${AT} answered 404`],
    ['a home page that is refused', { '/': { status: 403 } }, `${AT} answered 404`],
    ['a home page that is data', { '/': json({}) }, `${AT} answered 404`],
    ['a link to nothing', { '/': LINKED }, `${AT} answered 404; ${SITE}cat.json answered 404`],
    ['a linked file that is no catalog', { '/': LINKED, '/cat.json': json([]) },
      `${AT} answered 404; ${SITE}cat.json is not a JSON object`],
    ['a linked object without entries', { '/': LINKED, '/cat.json': json({}) },
      `${AT} answered 404; ${SITE}cat.json has no list of entries`],
  ])('finds none with %s', async (_, files, none) => {
    await expect(read(files as Record<string, Canned>)).resolves.toEqual({ none });
  });

  it.each<[string, Record<string, Canned>, string]>([
    ['a home page without an answer', { '/': new Error('boom') }, 'boom'],
    ['a home page that failed', { '/': { status: 503 } }, 'answered 503'],
    ['a home page asked too often', { '/': { status: 429 } }, 'answered 429'],
    ['a well-known file that failed', { '/.well-known/ai-catalog.json': { status: 500 } }, 'answered 500'],
    ['a link to a private address', { '/': html('<link rel="ai-catalog" href="http://127.0.0.1/c">') }, 'http://127.0.0.1/c was not asked'],
  ])('does not say that there is none with %s', async (_, files, reason) => {
    await expect(read(files)).rejects.toThrow(reason);
  });

  it('finds the link in the header of a home page that is data', async () => {
    await expect(read({ '/': { ...json({}), headers: { link: '</cat.json>; rel="ai-catalog"' } }, '/cat.json': json({ entries: [] }) }))
      .resolves.toMatchObject({ url: `${SITE}cat.json` });
  });

  it('throws when a file cannot be read', async () => {
    await expect(read({ '/.well-known/ai-catalog.json': { status: 503 } })).rejects.toThrow('503');
    await expect(read({ '/': LINKED, '/cat.json': { status: 429 } })).rejects.toThrow('429');
  });
});

describe('poppy', () => {
  const file = `${SITE}.well-known/poppy.json`;
  it('takes an object with a protocol version or an organization', async () => {
    for (const value of [{ protocol_version: '1.0' }, { organization: {} }]) {
      await expect(poppy(context({ '/.well-known/poppy.json': json(value) }).ctx))
        .resolves.toEqual({ url: file, finalUrl: file, value });
    }
    await expect(poppy(context({ '/.well-known/poppy.json': json({ ok: true }) }).ctx))
      .resolves.toEqual({ none: `${file} has neither protocol_version nor organization` });
    await expect(poppy(context({}).ctx)).resolves.toEqual({ none: `${file} answered 404` });
    await expect(poppy(context({ '/.well-known/poppy.json': { status: 500 } }).ctx)).rejects.toThrow('500');
  });

  it('lists the apis that have a type and a url, from a list or a mapping', () => {
    const api = { type: 'mcp', url: 'https://a.test/mcp', description: 'd' };
    const found = [{ type: 'mcp', url: 'https://a.test/mcp' }];
    expect(poppyApis({ apis: [api, { type: 'x' }, 3] })).toEqual(found);
    expect(poppyApis({ apis: { main: api } })).toEqual(found);
    expect(poppyApis({})).toEqual([]);
    expect(poppyApis({ apis: 'no' })).toEqual([]);
  });
});

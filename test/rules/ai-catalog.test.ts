import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned } from './context.ts';

const AT = `${SITE}.well-known/ai-catalog.json`;
const json = (value: unknown) => ({ body: JSON.stringify(value), type: 'application/json' });
const html = (body: string) => ({ body: `<!doctype html><html><body>${body}</body></html>`, type: 'text/html' });
const HOME = html('<a href="/.well-known/ai-catalog.json">For agents</a>');
const ENTRY = { identifier: 'a', type: 'x/y', url: '/a.json' };
const CATALOG = json({ specVersion: '1.0', entries: [ENTRY] });
const FILES = { '/': HOME, '/.well-known/ai-catalog.json': CATALOG };
const verdict = (files: Record<string, Canned>) => judge('ai-catalog', files);

describe('ai-catalog', () => {
  it.each([
    ['a link of the home page', HOME, {}],
    ['a link element', { ...html(''), body: '<!doctype html><link rel="ai-catalog" href="/.well-known/ai-catalog.json">' }, {}],
    ['a Link header', { ...html(''), headers: { link: '</.well-known/ai-catalog.json>; rel="ai-catalog"' } }, {}],
    ['a link in llms.txt', html(''), { '/llms.txt': { body: '# A\n\n[Catalog](https://www.a.test/.well-known/ai-catalog.json)' } }],
  ])('passes a catalog that %s leads to', async (_, home, more) => {
    await expect(verdict({ ...FILES, '/': home, ...more }))
      .resolves.toEqual({ status: 'pass', message: `${AT} lists 1 entry` });
  });

  it('passes a link to the address that the file redirects to', async () => {
    await expect(verdict({
      '/': html('<a href="/c.json">c</a>'), '/.well-known/ai-catalog.json': { to: '/c.json' },
      '/c.json': json({ specVersion: '1.0', entries: [ENTRY, ENTRY] }),
    })).resolves.toEqual({ status: 'pass', message: `${AT} lists 2 entries` });
  });

  it.each([
    ['faults', { entries: [ENTRY, {}, {}, {}, {}] },
      'no specVersion; entry 2 has no identifier, no type and neither url nor data; entry 3 has no identifier, no type and '
      + 'neither url nor data; 2 more entries have faults'],
    ['no entry', { specVersion: '1.0', entries: [] }, 'it has no entry'],
  ])('warns of %s', async (_, catalog, why) => {
    await expect(verdict({ ...FILES, '/.well-known/ai-catalog.json': json(catalog) }))
      .resolves.toEqual({ status: 'warn', message: `${AT}: ${why}` });
  });

  it('warns when nothing leads to the file', async () => {
    await expect(verdict({ ...FILES, '/': html('<a href="/other">o</a>') }))
      .resolves.toEqual({ status: 'warn', message: `${AT}: nothing on the home page or in llms.txt leads to it` });
  });

  it('warns when the catalog is only at a linked address', async () => {
    await expect(verdict({
      '/': html('<link rel="ai-catalog" href="/cat.json">'), '/cat.json': CATALOG,
    })).resolves.toEqual({
      status: 'warn', message: `${SITE}cat.json: it is not at /.well-known/ai-catalog.json`,
    });
  });

  it.each([
    ['nothing', {}],
    ['one JSON body for every address', Object.fromEntries(['/', '/.well-known/ai-catalog.json', '/llms.txt']
      .map((path) => [path, json({ ok: true })]))],
    ['one shell for every address', Object.fromEntries(['/', '/.well-known/ai-catalog.json', '/llms.txt']
      .map((path) => [path, html('<div id="app"></div>')]))],
  ])('fails %s', async (_, files) => {
    const finding = await verdict(files as Record<string, Canned>);
    expect(finding.status).toBe('fail');
    expect(finding.message).toContain(`no AI catalog: ${AT}`);
  });

  it('gives no verdict on the link when the home page or llms.txt cannot be read', async () => {
    await expect(verdict({ ...FILES, '/': new Error('boom') })).rejects.toThrow('boom');
    await expect(verdict({ ...FILES, '/': html(''), '/llms.txt': { status: 503 } })).rejects.toThrow('503');
    await expect(verdict({ ...FILES, '/llms.txt': { status: 503 } })).resolves.toHaveProperty('status', 'pass');
    await expect(verdict({ '/.well-known/ai-catalog.json': json({ entries: [ENTRY] }), '/': new Error('boom') }))
      .resolves.toEqual({ status: 'warn', message: `${AT}: no specVersion` });
  });
});

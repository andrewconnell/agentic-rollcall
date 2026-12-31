import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';
import { BROKEN, ld, script } from './ld.ts';

const run = (html: string) => judgePage('structured-data-linked', html);

describe('structured-data-linked', () => {
  it('passes a reference to a typed entity of the page', async () => {
    await expect(run(ld(
      { '@type': 'WebSite', publisher: { '@id': '#org' } }, { '@type': 'Organization', '@id': '#org' },
    ))).resolves.toEqual({ status: 'pass', message: 'entities of the page point to each other by @id' });
  });

  it('passes a reference across blocks and to a relative @id', async () => {
    const html = script('{"@context":"https://schema.org","@type":"Article","author":{"@id":"https://a.test/#me"}}')
      + script('{"@context":"https://schema.org","@type":"Person","@id":"#me","name":"A"}');
    await expect(run(html)).resolves.toHaveProperty('status', 'pass');
  });

  it.each([
    ['publisher', { '@type': 'Organization', '@id': '#org' }, { publisher: { '@type': 'Organization', '@id': '#org' } }],
    ['author', { '@type': 'Person', '@id': '#p' }, { author: { '@id': '#p', name: 'P' } }],
  ])('passes the %s written with more than its @id', async (_name, node, link) => {
    await expect(run(ld(node, { '@type': 'Article', ...link }))).resolves.toHaveProperty('status', 'pass');
  });

  it.each([
    ['unlinked entities with an @id', ld({ '@type': 'WebSite', '@id': '#w' }, { '@type': 'Organization' }),
      '2 entities of the page, and no reference leads to one of them'],
    ['a reference to an @id of no entity', ld({ '@type': 'WebSite', publisher: { '@id': '#o' } }, { '@type': 'Person' }),
      '2 entities of the page, and no reference leads to one of them'],
    ['no @id at all', ld({ '@type': 'WebSite' }, { '@type': 'Organization' }),
      '2 entities of the page, and no node has an @id to point to'],
  ])('warns, and does not fail, about %s', async (_name, html, message) => {
    await expect(run(html)).resolves.toEqual({ status: 'warn', message });
  });

  it.each(['', ld({ '@type': 'Article', author: { '@type': 'Person' } }),
    ld({ '@type': 'Article' }, { '@type': 'BreadcrumbList' }, { '@type': 'SiteNavigationElement' },
      { '@type': 'WebPageElement' })])('skips fewer than two entities: %s', async (html) => {
    await expect(run(html)).resolves
      .toEqual({ status: 'skip', message: 'fewer than two entities of its own to link' });
  });

  it('skips beside a broken block', async () => {
    await expect(run(ld({ '@type': 'WebSite' }, { '@type': 'Person' }) + BROKEN)).resolves.toEqual({
      status: 'skip', message: 'a JSON-LD block is broken; fix structured-data-valid first',
    });
  });
});

import { describe, expect, it } from 'vitest';
import { judge, SITE } from './context.ts';
import { BROKEN, ld } from './ld.ts';

const run = (body: string) => judge('site-identity', { [SITE]: { body: `<html>${body}`, type: 'text/html' } });

describe('site-identity', () => {
  it.each([
    [ld({ '@type': 'WebSite', name: 'A' }), 'WebSite'],
    [ld({ '@type': 'Article', publisher: { '@type': 'Organization', name: 'A' } }), 'Organization'],
    [ld({ '@type': 'Dentist', name: 'A', telephone: '1' }), 'Dentist'],
    [ld({ '@type': 'Organization' }, { '@type': 'Person', name: 'A' }), 'Person'],
  ])('passes %s', async (html, type) => {
    await expect(run(html)).resolves
      .toEqual({ status: 'pass', message: `${SITE} names the site: the ${type} A` });
  });

  it.each([
    [{ '@type': 'Hotel', name: 'A', url: SITE }, 'Hotel'],
    [{ '@type': 'Blog', name: 'A', url: 'http://www.a.test' }, 'Blog'],
    [{ '@type': 'MusicGroup', name: 'A', '@id': '/#band' }, 'MusicGroup'],
    [{ '@type': 'LegalService', name: 'A', url: { '@id': '/' } }, 'LegalService'],
    [{ '@type': 'Dentist', name: 'A', url: ['https://b.test/', '/'] }, 'Dentist'],
    [{ '@type': 'WebPage', name: 'A', url: '/' }, 'WebPage'],
  ])('passes any entity whose address is the home page: %o', async (node, type) => {
    await expect(run(ld(node))).resolves
      .toEqual({ status: 'pass', message: `${SITE} names the site: the ${type} A` });
  });

  it.each([
    { '@type': 'Hotel', name: 'A' }, { '@type': 'Hotel', name: 'A', url: '/rooms' },
    { '@type': 'Hotel', name: 'A', url: 'https://b.test/' }, { '@type': 'Hotel', name: 'A', url: 'http://[' },
    { '@type': 'Hotel', name: 'A', url: '/?p=1' }, { '@type': 'Hotel', name: 'A', url: 5 },
  ])('warns about another named entity: %o', async (node) => {
    await expect(run(ld(node))).resolves.toEqual({
      status: 'warn', message: `the Hotel A may name the site on ${SITE}, but its url is not the home page`,
    });
  });

  it('warns about a named entity without a type', async () => {
    await expect(run(ld({ '@id': '/x', name: 'A' }))).resolves.toHaveProperty('status', 'warn');
  });

  it('cuts a long type in the message', async () => {
    const type = 'x'.repeat(5000);
    for (const node of [{ '@type': [type, 'Organization'] }, { '@type': type, name: 'A', url: '/' }, { '@type': type, name: 'A' }]) {
      expect((await run(ld(node))).message.length).toBeLessThan(400);
    }
  });

  it.each([
    ['WebSite', [{ '@type': 'Person', name: 'Ada' }, { '@type': 'WebSite', name: 'A' }]],
    ['Organization', [{ '@type': 'Person', name: 'Ada' }, { '@type': ['Person', 'Organization'], name: 'A' }]],
    ['Dentist', [{ '@type': 'Person', name: 'Ada' }, { '@type': 'Dentist', name: 'A', telephone: '1' }]],
    ['Organization', [{ '@type': 'Event', name: 'E', address: 'x' }, { '@type': 'Organization', name: 'A' }]],
  ])('names the %s rather than what stands before it', async (type, nodes) => {
    await expect(run(ld(...nodes))).resolves
      .toEqual({ status: 'pass', message: `${SITE} names the site: the ${type} A` });
  });

  it('names an entity without a type by what it is', async () => {
    await expect(run(ld({ '@id': '#o', name: 'A', logo: '/l.png' }))).resolves
      .toHaveProperty('message', `${SITE} names the site: the entity A`);
  });

  it('warns about an identity entity without a name', async () => {
    await expect(run(ld({ '@type': 'Organization', url: SITE }))).resolves.toEqual({
      status: 'warn', message: `the Organization that names the site on ${SITE} has no name`,
    });
  });

  it('warns about an identity entity with neither a name nor a type', async () => {
    await expect(run(ld({ '@id': '#o', name: '', telephone: '1' }))).resolves
      .toHaveProperty('message', `the entity that names the site on ${SITE} has no name`);
  });

  it.each(['<div itemtype="https://schema.org/Organization">', '<div typeof="schema:WebSite">'])(
    'warns about identity outside JSON-LD: %s', async (html) => {
      await expect(run(html)).resolves.toEqual({
        status: 'warn', message: `${SITE} identifies the site in microdata or RDFa, not in JSON-LD`,
      });
    });

  it.each([
    '', ld({ '@type': 'WebPage', name: 'A' }), ld({ '@type': 'Dentist', telephone: '1' }),
    ld({ '@type': 'BreadcrumbList', '@id': '/#crumbs', name: 'A' }), ld({ '@type': 'BlogPosting', name: 'A' }),
    ld({ '@type': 'AboutPage', '@id': '/#page', name: 'A' }), ld({ '@type': 'Thing', brand: { '@type': 'Brand', name: 'A' } }),
  ])(
    'fails a home page that names no site: %s', async (html) => {
      await expect(run(html)).resolves.toEqual({
        status: 'fail', message: `${SITE} has no structured data that names the site or its organization`,
      });
    });

  it('warns in place of fail beside a broken block', async () => {
    await expect(run(BROKEN)).resolves.toEqual({
      status: 'warn',
      message: `no identity was read from ${SITE}; fix structured-data-valid first, as a block is broken`,
    });
  });

  it('skips a home page on another origin', async () => {
    await expect(judge('site-identity', {
      [SITE]: { to: 'https://b.test/' }, 'https://b.test/': { body: '<html>', type: 'text/html' },
    })).resolves.toEqual({ status: 'skip', message: `${SITE} redirects to https://b.test` });
  });

  it('cannot judge a home page that answers with an error', async () => {
    await expect(judge('site-identity', {})).rejects.toThrow('the home page answered 404');
  });
});

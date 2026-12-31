import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';
import { BROKEN, ld, script } from './ld.ts';

const run = (html: string) => judgePage('structured-data-valid', html);

describe('structured-data-valid', () => {
  it('skips a page without JSON-LD', async () => {
    await expect(run('<div itemtype="https://schema.org/Thing">')).resolves
      .toEqual({ status: 'skip', message: 'the page has no JSON-LD' });
  });

  it('passes blocks that parse and are complete', async () => {
    await expect(run(ld(
      { '@type': 'WebSite', name: 'A' }, { '@type': 'Article', name: 'B' }, { '@type': 'Event', name: 'C', startDate: '2026' },
      { '@type': 'Offer', lowPrice: 1 }, { '@type': 'Question', suggestedAnswer: {} },
      { '@type': 'Article', headline: 'H', author: { '@type': 'Person' } },
      { '@type': 'Organization', '@id': '#elsewhere' },
      { '@type': 'WebPage', about: { '@type': 'Person', '@id': '#p' } },
    ))).resolves.toEqual({ status: 'pass', message: '1 JSON-LD block parses, and its entities have their basic properties' });
    await expect(run(ld({ '@type': 'Thing' }) + ld({ '@type': 'Thing' }))).resolves
      .toHaveProperty('message', '2 JSON-LD blocks parse, and their entities have their basic properties');
  });

  it('fails a block that does not parse, and names it', async () => {
    await expect(run(ld({ '@type': 'Thing' }) + BROKEN)).resolves
      .toEqual({ status: 'fail', message: 'JSON-LD block 2 is not JSON' });
    await expect(run(BROKEN + script('1'))).resolves
      .toEqual({ status: 'fail', message: 'JSON-LD block 1 is not JSON (2 blocks are broken)' });
  });

  it('warns about a bare block', async () => {
    await expect(run(script('{"@type":"Thing"}'))).resolves
      .toEqual({ status: 'warn', message: 'JSON-LD block 1 has no @context or no @type' });
  });

  it.each([
    [{ '@type': 'Organization' }, 'the Organization entity has no name'],
    [{ '@type': 'Person', name: '' }, 'the Person entity has no name'],
    [{ '@type': 'BlogPosting' }, 'the BlogPosting entity has no headline or name'],
    [{ '@type': 'FAQPage', mainEntity: [] }, 'the FAQPage entity has no mainEntity'],
    [{ '@type': 'Question' }, 'the Question entity has no acceptedAnswer or suggestedAnswer'],
    [{ '@type': 'BreadcrumbList' }, 'the BreadcrumbList entity has no itemListElement'],
    [{ '@type': 'AggregateOffer' }, 'the AggregateOffer entity has no price or priceSpecification or lowPrice'],
    [{ '@type': 'Event', name: 'A' }, 'the Event entity has no startDate'],
  ])('warns about %j', async (node, message) => {
    await expect(run(ld(node))).resolves.toEqual({ status: 'warn', message });
  });

  it('asks a nested entity that has an @id and properties, and counts the others', async () => {
    const nested = { '@type': 'WebPage', about: { '@type': 'Product', '@id': '#p', sku: '1' } };
    await expect(run(ld(nested, { '@type': 'Recipe' }))).resolves.toEqual({
      status: 'warn', message: 'the Product entity has no name (2 properties are missing)',
    });
  });
});

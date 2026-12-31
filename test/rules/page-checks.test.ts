import { describe, expect, it } from 'vitest';
import { pageHtml } from '../../src/own/check.ts';
import { CHECKS } from '../../src/rules/index.ts';
import { judgePage, SITE } from './context.ts';

const PAGE_CHECKS = [...CHECKS.values()].filter((check) => check.judges === 'page').map((check) => check.rule);

const MALFORMED = {
  'unclosed tags': '<div><p><h1>a<a href=/x><img src=i><title>',
  'two titles': '<title>a</title><title>b</title>',
  'no html element': '<p>text</p>',
  'deep nesting': '<div>'.repeat(100_000),
};

describe('page checks on malformed HTML', () => {
  it('covers each rule that judges a page', () => {
    expect(PAGE_CHECKS).toEqual([
      'link-headers', 'indexing-allowed', 'pages-open-to-ai-search', 'server-rendered-content', 'document-title',
      'heading-order', 'semantic-landmarks', 'page-language', 'image-alt-text', 'link-text', 'form-labels', 'form-autocomplete', 'button-names',
      'webmcp-form-descriptions', 'webmcp-safe-submit', 'markdown-negotiation', 'markdown-urls',
      'markdown-size', 'markdown-code-fences', 'markdown-links-portable', 'markdown-complete',
      'markdown-parity', 'bulk-data-kept-out', 'tabbed-content-size', 'tabbed-content-headings',
      'llms-txt-pointer-markdown', 'llms-txt-pointer-html',
      'structured-data-valid', 'structured-data-page-type', 'structured-data-linked', 'faq-structured-data',
      'listing-structured-data', 'content-dates', 'content-refreshed', 'docs-pages-structured',
      'author-attribution',
      'no-login-wall', 'redirects-are-simple', 'cache-headers',
      'html-text-size', 'html-download-size', 'content-starts-early', 'aria-hidden-use',
    ]);
  });

  // one test for each check and page, so that the time limit is that of one check
  const CASES = Object.entries(MALFORMED).flatMap(([name, html]) => PAGE_CHECKS.map((rule) => ({ rule, name, html })));

  it.each(CASES)('$rule gives a verdict on $name', async ({ rule, html }) => {
    await expect(judgePage(rule, html)).resolves.toHaveProperty('status');
  });

  it('refuses a page that was not parsed', () => {
    const page = { url: SITE, html: null } as Parameters<typeof pageHtml>[0];
    expect(() => pageHtml(page)).toThrow(`${SITE} is not HTML`);
  });
});

import { describe, expect, it } from 'vitest';
import { codeBlocks, docsAddress, docsLinks, docsPage, docsPlatform, docsSign, mayBeDocs, ownSite } from '../../src/own/developer.ts';
import { parseHtml } from '../../src/own/check.ts';
import { context, HUGE, SITE, type Canned } from '../rules/context.ts';

const address = (url: string): boolean => docsAddress(new URL(url, SITE));
const links = (html: string, base = SITE) => docsLinks(parseHtml(html), new URL(base))
  .map(({ url, text, hidden }) => [url.href, text, hidden]);
const page = (html: string | null, url = `${SITE}docs`) => ({
  url,
  response: { url, finalUrl: url, status: 200, headers: new Headers(), body: html ?? '', bytes: 0, truncated: false, redirects: [], waited: 0 },
  html: html === null ? null : parseHtml(html),
});

const CODE = '<pre>npm test</pre>';
const DOCUSAURUS = '<meta name="Generator" content="Docusaurus v3.1">';
const html = (body: string, type = 'text/html'): Canned => ({ body: `<!doctype html>${body}`, type });

describe('docsAddress', () => {
  it.each([
    '/docs', '/en/Documentation/start', '/developer', '/developers/', '/dev-docs/a', '/api-docs', '/apidocs',
    '/api-reference', '/reference/x', '/en-us/product/docs', '/zh_hans/docs', '/v2/docs/a', '/sdk', '/sdks', '/doc', 'https://docs.a.test/', 'https://developer.shop.a.test/x',
  ])('takes %s', (url) => expect(address(url)).toBe(true));

  it.each([
    '/', '/mydocs', '/docs.html', '/docs/terms.pdf', '/docs/a.DOCX', '/docs/a.doc', '/docs/a.zip',
    'https://docs.test/', 'https://docs.google.com/document/d/1', '/a/b/docs', '/en/a/b/sdk', '/category/developer/',
    '/tags/sdk/', '/tag/api-docs', '/topics/docs', '/author/developer', '/archive/docs', '/blog/docs', '/news/sdk',
    '/post/docs', '/articles/reference', '/docs/category/x', 'https://docs.a.test/blog/x',
  ])('leaves %s', (url) => expect(address(url)).toBe(false));
});

describe('ownSite', () => {
  it.each([
    ['docs.a.test', 'a.test'], ['a.test', 'www.a.test'], ['docs.a.test.', 'a.test'], ['docs.a.co.uk', 'www.a.co.uk'],
    ['127.0.0.1', '127.0.0.1'],
  ])('takes %s for %s', (host, site) => expect(ownSite(host, site)).toBe(true));

  it.each([
    ['developer.mozilla.org', 'a.test'], ['b.co.uk', 'a.co.uk'], ['a.com.au', 'b.com.au'], ['10.0.0.1', '192.168.0.1'],
    ['localhost', 'a.test'],
  ])('leaves %s for %s', (host, site) => expect(ownSite(host, site)).toBe(false));
});

describe('docsPlatform', () => {
  it.each([
    'Docusaurus v3', 'mkdocs-1.6', 'Sphinx 8', 'Mintlify', 'GitBook (1)', 'VitePress', 'VuePress 2', 'Starlight',
    'Antora 3', 'docfx', 'ReadMe',
  ])('knows %s', (generator) => {
    expect(docsPlatform(parseHtml(`<meta name="generator" content="${generator}">`))).toBe(generator);
  });

  it('leaves other generators and other meta elements', () => {
    expect(docsPlatform(parseHtml('<meta name="generator" content="Hugo"><meta name="x" content="sphinx">'))).toBeNull();
    expect(docsPlatform(parseHtml('<meta name="generator">'))).toBeNull();
  });
});

describe('docsLinks', () => {
  it('takes a link by its address or by a short text that names documentation', () => {
    expect(links('<a href="/docs/a#x">Start</a><a href="/x">Our API</a><a href="/y">ドキュメント一覧</a>'
      + '<a href="/z" aria-label="Developers"></a><a href="/w">Entwickler</a>')).toEqual([
      [`${SITE}docs/a`, 'Start', false], [`${SITE}x`, 'Our API', false], [`${SITE}y`, 'ドキュメント一覧', false],
      [`${SITE}z`, 'Developers', false], [`${SITE}w`, 'Entwickler', false],
    ]);
  });

  it('counts a text of 40 characters and not one of 41', () => {
    const forty = `docs ${'x'.repeat(35)}`;
    expect(links(`<a href="/a">${forty}</a>`)).toHaveLength(1);
    expect(links(`<a href="/a">${forty}x</a>`)).toEqual([]);
    expect(links('<a href="/post">How developers use our new API every day of the week</a>')).toEqual([]);
  });

  it('leaves the page itself, other schemes, unreadable addresses and stored documents', () => {
    expect(links('<a href="#top">Docs</a><a href="/">Docs</a><a href="mailto:a@a.test">API</a><a>docs</a>'
      + '<a href="http://[">docs</a><a href="https://docs.google.com/forms/d/1">docs</a><a href="/x">docsy</a>'
      + '<template><a href="/docs">t</a></template>')).toEqual([]);
  });

  it('leaves the documentation of another site', () => {
    expect(links('<a href="https://developer.mozilla.org/docs">Docs</a><a href="https://docs.a.test/">x</a>')
      .map((link) => link[0])).toEqual([`${SITE}`.replace('a.test', 'docs.a.test')]);
  });

  it('reads the text of a link left open up to the next one', () => {
    expect(links('<a href="/a"><b>Docs</b> <a href="/docs">here</a></a>').map((link) => link[1])).toEqual(['Docs', 'here']);
  });

  it('marks the links under a hidden element', () => {
    expect(links('<div hidden><a href="/docs">a</a></div><a aria-hidden="true" href="/api-docs">b</a><a href="/sdk">c</a>')
      .map((link) => link[2])).toEqual([true, true, false]);
  });
});

describe('codeBlocks', () => {
  const named = (markup: string): boolean => codeBlocks(parseHtml(markup)).every((block) => block.named);

  it.each([
    '<div class="language-bash"><div><pre class="prism-code"><code>a</code></pre></div></div>',
    '<pre><code language="bash">a</code></pre>',
    '<div class="language-python highlight"><pre>a</pre></div>',
    '<div class="highlight-python notranslate"><div class="highlight"><pre>a</pre></div></div>',
    '<pre><code class="hljs python">a</code></pre>',
    '<div class="sourceCode"><pre class="sourceCode r"><code>a</code></pre></div>',
    '<div class="hljs ruby"><pre>a</pre></div>',
    '<pre class="brush: js">a</pre>',
    '<pre><code class="lang-text">a</code></pre>',
    '<pre data-language="none">a</pre>',
    '<div data-lang="go"><pre>a</pre></div>',
    '<pre data-code-lang="sh">a</pre>',
    '<pre><span><i class="language-js">a</i></span></pre>',
  ])('reads a language from %s', (markup) => expect(named(markup)).toBe(true));

  it.each([
    '<pre><code>a</code></pre>', '<pre><code class="hljs">a</code></pre>', '<pre class="sourceCode">a</pre>',
    '<pre data-lang="">a</pre>', '<html lang="en"><body class="language-en"><pre>a</pre></body></html>',
    '<div class="highlight"><pre>a</pre></div>',
  ])('reads none from %s', (markup) => expect(named(markup)).toBe(false));

  it('reads the class of a parent once, however many blocks it holds', () => {
    const root = parseHtml(`<div class="${'a '.repeat(50_000)}">${'<pre></pre>'.repeat(20_000)}</div>`);
    const started = performance.now();
    expect(codeBlocks(root)).toHaveLength(20_000);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('gives the text and lines of each visible block', () => {
    expect(codeBlocks(parseHtml('<pre>\na<br>b<br></pre><pre hidden>x</pre><div hidden><pre>y</pre></div>'))
      .map(({ text, lines }) => [text.replace(/\s+/g, ' '), lines])).toEqual([['a b', 2]]);
  });
});

describe('docsPage', () => {
  it.each([
    ['address and generator', `${DOCUSAURUS}<p>a</p>`, `${SITE}docs`, 'its address'],
    ['address and code', CODE, `${SITE}docs`, 'code block'],
    ['generator and code', DOCUSAURUS + CODE, `${SITE}a`, 'code block'],
    ['address and TechArticle', '<script type="application/ld+json">{"@type":"TechArticle"}</script>', `${SITE}docs`, 'structured data'],
    ['address and APIReference', '<script type="application/ld+json">{"@type":"APIReference"}</script>', `${SITE}docs`, 'structured data'],
  ])('names a page by %s', (_, markup, url, why) => expect(docsPage(page(markup, url))).toContain(why));

  it.each([
    ['its address alone', '<p>Terms</p>', `${SITE}docs/`],
    ['its generator alone', DOCUSAURUS, `${SITE}a`],
    ['code alone', CODE, `${SITE}a`],
    ['code in a menu', `<nav>${CODE}</nav>`, `${SITE}docs`],
    ['hidden or empty code', '<pre hidden>a</pre><pre> </pre>', `${SITE}docs`],
    ['a blog', DOCUSAURUS + CODE, `${SITE}blog/docs`],
    ['news', DOCUSAURUS + CODE, `${SITE}News/a`],
    ['posts', DOCUSAURUS + CODE, `${SITE}posts/a`],
  ])('does not name a page by %s', (_, markup, url) => expect(docsPage(page(markup, url))).toBeNull());

  it('does not name what is not HTML', () => expect(docsPage(page(null))).toBeNull());
});

it('takes a page for likely documentation by a weaker address and code', () => {
  expect(mayBeDocs(page(CODE, `${SITE}learn`))).toBe(true);
  expect(mayBeDocs(page('<p>a</p>', `${SITE}learn`))).toBe(false);
  expect(mayBeDocs(page(CODE, `${SITE}blog/learn`))).toBe(false);
  expect(mayBeDocs(page(null, `${SITE}learn`))).toBe(false);
});

describe('docsSign', () => {
  const home = html('<p>home</p>');
  const sign = (files: Record<string, Canned>, pages = [SITE]) => {
    const { ctx, asked } = context({ '/': home, ...files }, pages);
    return { found: docsSign(ctx), asked };
  };

  it('asks the first three pages of the run at documentation addresses, then /docs and /developers', async () => {
    const pages = [SITE, ...['1', '2', '3', '4'].map((name) => `${SITE}docs/${name}`)];
    const { found, asked } = sign({}, pages);
    await expect(found).resolves.toBeNull();
    expect(asked.slice(1).map((url) => new URL(url).pathname))
      .toEqual(['/docs/1', '/docs/2', '/docs/3', '/docs', '/developers']);
  });

  it('gives the first page that is documentation', async () => {
    const { found, asked } = sign({ '/docs': { to: '/docs/start' }, '/docs/start': html(CODE) });
    await expect(found).resolves.toBe(`${SITE}docs/start`);
    expect(asked).not.toContain(`${SITE}developers`);
  });

  it.each([
    ['the home page again', { '/docs': home }],
    ['JSON', { '/docs': { body: '{"docs":1}', type: 'application/json' } }],
    ['markdown', { '/docs': { body: '# Not found', type: 'text/markdown' } }],
    ['another host', { '/docs': { to: 'https://other.test/docs' }, 'https://other.test/docs': html(CODE) }],
    ['a subdomain', { '/docs': { to: 'https://b.a.test/docs' }, 'https://b.a.test/docs': html(CODE) }],
    ['no documentation', { '/docs': html('<p>Downloads</p>') }],
    ['a 201', { '/docs': { status: 201, body: CODE, type: 'text/html' } }],
  ] as Array<[string, Record<string, Canned>]>)('does not count %s', async (_, files) => {
    await expect(sign(files).found).resolves.toBeNull();
  });

  it.each([
    [{ status: 503 }, 'answered 503'], [{ status: 429 }, 'answered 429'], [new Error('reset'), 'reset'],
    [HUGE, 'larger than 5 MB'],
  ] as Array<[Canned, string]>)('throws what could not be read when nothing counts', async (answer, reason) => {
    await expect(sign({ '/docs': answer }).found).rejects.toThrow(reason);
    await expect(sign({ '/docs': answer, '/developers': html(CODE) }).found).resolves.toBe(`${SITE}developers`);
  });
});

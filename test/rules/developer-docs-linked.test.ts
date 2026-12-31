import { describe, expect, it } from 'vitest';
import { context, HUGE, judge, SITE, type Canned } from './context.ts';
import { CHECKS } from '../../src/rules/index.ts';

const html = (body: string): Canned => ({ body: `<!doctype html><body>${body}</body>`, type: 'text/html' });
const DOCS = html('<pre>npm test</pre>');
const run = (home: string, files: Record<string, Canned> = {}) => judge('developer-docs-linked', { '/': html(home), ...files });
const SHELL = '<div id="app"></div><script src="/app.js"></script>';

describe('developer-docs-linked', () => {
  it('passes a home page that is documentation itself', async () => {
    await expect(run('<meta name="generator" content="Sphinx">')).resolves
      .toMatchObject({ status: 'pass', message: expect.stringContaining('itself') });
    await expect(judge('developer-docs-linked', { 'https://docs.a.test/': html('x') }, 'https://docs.a.test/'))
      .resolves.toMatchObject({ status: 'pass' });
  });

  it('passes a visible link to a page that is there, also on a subdomain', async () => {
    await expect(run('<a href="https://docs.a.test/">x</a>', { 'https://docs.a.test/': {} })).resolves
      .toEqual({ status: 'pass', message: `${SITE} links to https://docs.a.test/, which answered 200` });
  });

  it('tries the next link when the best one is gone, the best first', async () => {
    const { ctx, asked } = context({
      '/': html('<a href="/x">API</a><a href="/developers">Developers</a>'), '/x': {},
    });
    const check = CHECKS.get('developer-docs-linked')!;
    await expect(check.judges === 'site' && check.run(ctx)).resolves
      .toMatchObject({ status: 'pass', message: expect.stringContaining('/x,') });
    expect(asked).toEqual([SITE, `${SITE}developers`, `${SITE}x`]);
  });

  it('counts a link that could not be asked, and any answer but 404 and 410', async () => {
    await expect(run('<a href="/docs">Docs</a>', { '/docs': new Error('reset') })).resolves
      .toMatchObject({ status: 'pass', message: expect.stringContaining('could not be asked') });
    await expect(run('<a href="/docs">Docs</a>', { '/docs': { status: 403 } })).resolves.toMatchObject({ status: 'pass' });
  });

  it('asks no more than three links, and skips when all are broken and nothing is found', async () => {
    const home = [1, 2, 3, 4].map((n) => `<a href="/docs/${n}">x</a>`).join('');
    await expect(run(home, { '/docs/4': {}, '/docs/2': { status: 410 } })).resolves.toMatchObject({
      status: 'skip', message: expect.stringContaining('link'),
    });
  });

  it('warns when only a hidden link leads there', async () => {
    await expect(run('<a href="/x">Docs</a><div hidden><a href="/docs">x</a></div>', { '/docs': DOCS })).resolves
      .toMatchObject({ status: 'warn', message: expect.stringContaining('hidden') });
  });

  it('fails when documentation is found and no link leads there', async () => {
    await expect(run('<a href="/about">About</a>', { '/docs': DOCS })).resolves
      .toEqual({ status: 'fail', message: `${SITE}docs is developer documentation, and no visible link of ${SITE} leads there` });
    await expect(run('<a href="/developers">Docs</a>', { '/docs': DOCS })).resolves.toMatchObject({ status: 'fail' });
  });

  it('warns when the home page has no link at all but a script, and fails without the script', async () => {
    await expect(run(SHELL, { '/docs': DOCS })).resolves.toMatchObject({ status: 'warn' });
    await expect(run('<p>hi</p>', { '/docs': DOCS })).resolves.toMatchObject({ status: 'fail' });
    await expect(run(`${SHELL}<a href="/a">a</a>`, { '/docs': DOCS })).resolves.toMatchObject({ status: 'fail' });
  });

  it('skips a site with no sign of documentation, such as a blog', async () => {
    await expect(run('<a href="/blog/a">How developers use our new API every day of the week</a>', {
      '/blog/a': html('<pre>npm install x</pre>'),
    })).resolves.toMatchObject({ status: 'skip' });
  });

  it('skips a site that answers one shell for every address', async () => {
    await expect(run(SHELL, { '/docs': html(SHELL), '/developers': html(SHELL) })).resolves.toMatchObject({ status: 'skip' });
  });

  it('skips a home page that redirects to another host', async () => {
    await expect(judge('developer-docs-linked', { '/': { to: 'https://b.test/' }, 'https://b.test/': html('x') }))
      .resolves.toMatchObject({ status: 'skip' });
  });

  it('shows no documentation of its own for a link to another site', async () => {
    await expect(run('<a href="https://developer.mozilla.org/docs/Web">MDN Docs</a>', {
      'https://developer.mozilla.org/docs/Web': DOCS,
    })).resolves.toMatchObject({ status: 'skip' });
  });

  it('does not take a tag page of the run for documentation', async () => {
    await expect(judge('developer-docs-linked', {
      '/': html('<a href="/a">a</a>'), '/category/developer/': DOCS, '/tags/sdk/': DOCS,
    }, SITE, [SITE, `${SITE}category/developer/`, `${SITE}tags/sdk/`])).resolves.toMatchObject({ status: 'skip' });
  });

  it('judges a link to a page of the run by where it ends', async () => {
    const files = { '/': html('<a href="/start">Get started</a>'), '/start': { to: '/docs' }, '/docs': DOCS };
    await expect(judge('developer-docs-linked', files, SITE, [SITE, `${SITE}start`])).resolves.toEqual({
      status: 'pass', message: `${SITE} links to ${SITE}start, which redirects to ${SITE}docs`,
    });
    // a page that is not of the run is not asked
    await expect(judge('developer-docs-linked', files)).resolves.toMatchObject({ status: 'fail' });
  });

  it('does not count a redirect to another site, to no documentation, or a page that failed', async () => {
    const home = html('<a href="/a">a</a><a href="/b">b</a><a href="/c">c</a>');
    await expect(judge('developer-docs-linked', {
      '/': home, '/a': { to: 'https://docs.b.test/' }, '/b': { to: '/about' }, '/c': new Error('reset'), '/docs': DOCS,
    }, SITE, [SITE, `${SITE}a`, `${SITE}b`, `${SITE}c`])).resolves.toMatchObject({ status: 'fail' });
  });

  it('passes a link to where the documentation was found', async () => {
    await expect(run('<a href="/guide#x">Read</a><a href="/">Home</a><a>none</a>', {
      '/docs': { to: '/guide/' }, '/guide/': { body: '<meta name="generator" content="Sphinx"><pre>a</pre>', type: 'text/html' },
    })).resolves.toMatchObject({ status: 'pass', message: expect.stringContaining('/guide/') });
  });

  describe('a visible link whose address is not surely documentation', () => {
    const learn = '<a href="/about">About</a><a href="/learn">Learn</a>';

    it.each([
      ['a generator and code', '<meta name="generator" content="Docusaurus"><pre>npm test</pre>'], ['code', '<pre>npm test</pre>'],
    ])('passes when its page shows %s', async (_, body) => {
      await expect(run(learn, { '/docs': DOCS, '/learn': html(body) })).resolves.toEqual({
        status: 'pass', message: `${SITE} links to ${SITE}learn, which is documentation`,
      });
    });

    it('passes a page of the run that a generator of documentation built, at any address', async () => {
      const start = html('<meta name="generator" content="Docusaurus"><pre>npm test</pre>');
      await expect(judge('developer-docs-linked', {
        '/': html('<a href="/start">Start</a>'), '/start': start, '/docs': DOCS,
      }, SITE, [SITE, `${SITE}start`])).resolves.toMatchObject({ status: 'pass', message: expect.stringContaining('/start') });
    });

    it.each<[string, Canned]>([
      ['shows no code', html('<p>Courses</p>')], ['is gone', { status: 404 }], ['is no HTML', { body: '# Learn' }],
      ['is the home page again', html(learn)], ['is on another site', { to: 'https://b.test/learn' }],
    ])('fails when its page %s', async (_, answer) => {
      await expect(run(learn, { '/docs': DOCS, '/learn': answer, 'https://b.test/learn': DOCS })).resolves
        .toMatchObject({ status: 'fail' });
    });

    it.each<[string, Canned]>([
      ['failed', { status: 503 }], ['was refused', { status: 403 }], ['is too large', HUGE], ['was reset', new Error('reset')],
    ])('warns when its page %s', async (_, answer) => {
      await expect(run(learn, { '/docs': DOCS, '/learn': answer })).resolves.toMatchObject({
        status: 'warn', message: expect.stringContaining(`${SITE}learn, which could not be read`),
      });
    });

    it('asks at most 5, and none under a blog or on another site', async () => {
      const home = ['/blog/learn', 'https://b.test/learn', ...[1, 2, 3, 4, 5, 6].map((n) => `/learn/${n}`)]
        .map((href) => `<a href="${href}">x</a>`).join('');
      const { ctx, asked } = context({ '/': html(home), '/docs': DOCS });
      const check = CHECKS.get('developer-docs-linked')!;
      await expect(check.judges === 'site' && check.run(ctx)).resolves.toMatchObject({ status: 'fail' });
      expect(asked.filter((url) => url.includes('learn')).map((url) => new URL(url).pathname))
        .toEqual([1, 2, 3, 4, 5].map((n) => `/learn/${n}`));
    });
  });

  it('throws when /docs could not be read and there is no other sign', async () => {
    await expect(run('<a href="/a">a</a>', { '/docs': { status: 503 } })).rejects.toThrow('answered 503');
  });
});

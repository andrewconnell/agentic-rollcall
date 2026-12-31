import { describe, expect, it } from 'vitest';
import { context, judge, SITE, type Canned } from './context.ts';
import { CHECKS } from '../../src/rules/index.ts';

const html = (body: string, lang = 'en') => ({ body: `<!doctype html><html lang="${lang}"><body>${body}</body></html>`, type: 'text/html' });
const LONG = 'We write about tides and the sea. '.repeat(8);
const home = (links: string, lang = 'en') => html(`<h1>Home</h1>${links}`, lang);
const text = (title: string) => html(`<nav>Home</nav><main><h1>${title}</h1><p>${LONG}</p></main>`);
const LINKS = '<footer><a href="/about">About us</a> <a href="/contact">Contact</a> <a href="/privacy">Privacy Policy</a></footer>';
const SITE_OF_THREE = { '/': home(LINKS), '/about': text('About'), '/contact': html('<p>1 Quay Street</p>'), '/privacy': text('Privacy') };

const verdict = (files: Record<string, Canned>) => judge('trust-pages', files);
async function withRequests(files: Record<string, Canned>) {
  const check = CHECKS.get('trust-pages')!;
  if (check.judges !== 'site') throw new Error('not a site check');
  const { ctx, asked } = context(files);
  return { finding: await check.run(ctx), asked };
}

describe('trust-pages', () => {
  it('passes three pages that the home page links', async () => {
    const { finding, asked } = await withRequests(SITE_OF_THREE);
    expect(finding).toEqual({
      status: 'pass',
      message: `found about (${SITE}about), contact (${SITE}contact), privacy (${SITE}privacy)`,
    });
    expect(asked).toHaveLength(4);
  });

  it('finds German links by their text, and pages by the last part of their address', async () => {
    await expect(verdict({
      '/': home('<a href="/u">Über uns</a><a href="/k">Kontakt</a><a href="/d"><img src="i" alt="Datenschutz&shy;erklärung"></a>', 'de'),
      '/u': text('Wir'), '/k': html('<form></form><p>Post</p>'), '/d': text('D'),
    })).resolves.toHaveProperty('status', 'pass');
    await expect(verdict({
      '/': home('<a href="/x/who-we-are.html">Us</a><a href="/get_in_touch/">Hi</a><a href="/legal">Small print</a>'),
      '/x/who-we-are.html': text('Us'), '/get_in_touch/': text('Hi'), '/legal': text('Legal'),
    })).resolves.toHaveProperty('status', 'pass');
  });

  it('tries the usual addresses when the home page links none', async () => {
    const { finding, asked } = await withRequests({ ...SITE_OF_THREE, '/': home('<a href="#about">About</a><a href="javascript:x()">Contact</a>') });
    expect(finding.status).toBe('pass');
    expect(asked.sort()).toEqual([
      SITE, `${SITE}about`, `${SITE}contact`, `${SITE}privacy`, `${SITE}rollcall-missing-page-check-7f3a9c`,
    ]);
  });

  it('reads an address that does not decode as it is written', async () => {
    await expect(verdict({
      ...SITE_OF_THREE, '/': home('<a href="/about%E0%A4%A">x</a><a href="/contact">Contact</a><a href="/privacy">Privacy</a>'),
      '/about%E0%A4%A': text('About'),
    })).resolves.toHaveProperty('status', 'pass');
  });

  it.each(['mailto:a@a.test', 'TEL:+1-555'])('counts a %s link as the contact page', async (href) => {
    const { finding, asked } = await withRequests({
      ...SITE_OF_THREE, '/': home(`<a href="/about">About</a><a href="/privacy">Privacy</a><a href="${href}">Write</a>`),
    });
    expect(finding.status).toBe('pass');
    expect(finding.message).toContain('contact (a mailto: or tel: link)');
    expect(asked).toHaveLength(3);
  });

  it('counts a link to another origin, and does not request it', async () => {
    const { finding, asked } = await withRequests({
      ...SITE_OF_THREE, '/': home('<a href="/about">About</a><a href="/contact">Contact</a><a href="https://policies.test/p">Privacy</a>'),
    });
    expect(finding.status).toBe('pass');
    expect(asked.filter((url) => url.startsWith('https://policies.test'))).toEqual([]);
  });

  it.each([
    ['answers 404', { status: 404 }, `${SITE}about answered 404`],
    ['is not HTML', { body: LONG }, `${SITE}about is not an HTML page`],
    ['leads to the home page', { to: '/' }, `${SITE}about shows the home page`],
    ['is the home page again', home(LINKS), `${SITE}about shows the home page`],
    ['has little text', html(`<header>${LONG}</header><nav>${LONG}</nav><footer>${LONG}</footer><div hidden>${LONG}</div><p>Hi</p>`),
      `${SITE}about has too little text`],
  ])('warns about a page that %s', async (_name, answer, why) => {
    await expect(verdict({ ...SITE_OF_THREE, '/about': answer })).resolves.toEqual({
      status: 'warn',
      message: `found contact (${SITE}contact), privacy (${SITE}privacy); missing or short: about (${why})`,
    });
  });

  it('asks a contact page for one character', async () => {
    await expect(verdict({ ...SITE_OF_THREE, '/contact': html('<nav>x</nav>') })).resolves.toHaveProperty('status', 'warn');
  });

  const everywhere = (home: Canned, answer: Canned) =>
    verdict({ '/': home, '/about': answer, '/contact': answer, '/privacy': answer });

  it('fails a site that answers every address with a home page that has content', async () => {
    // the same text in a body that differs
    for (const answer of [html(`<div>${LONG}</div>`), html(`<div data-n="2">${LONG}</div>`)]) {
      await expect(everywhere(html(`<div>${LONG}</div>`), answer)).resolves.toEqual({
        status: 'fail',
        message: `none of the about, contact and privacy pages was found with content: ${SITE}about shows the home page; `
          + `${SITE}contact shows the home page; ${SITE}privacy shows the home page`,
      });
    }
  });

  it.each([
    ['a shell without text', '', ' '], ['a shell that says it is loading', 'Loading', 'Loading'],
    ['a shell with a line of text', 'The application needs a moment to load', 'The application needs a moment to load'],
  ])('only warns about a site that answers every address with %s', async (_name, first, other) => {
    await expect(everywhere(html(`<div id="app">${first}</div>`), html(`<div id="app" data-n="2">${other}</div>`)))
      .resolves.toEqual({
        status: 'warn',
        message: 'the links of the home page cannot be read, as it is an almost empty shell; '
          + `${SITE}about shows the home page; ${SITE}contact shows the home page; ${SITE}privacy shows the home page`,
      });
  });

  it('only warns about a shell that a script fills, also when other addresses answer 404', async () => {
    await expect(verdict({ '/': html('<div id="app"></div><script src="/app.js"></script>') }))
      .resolves.toHaveProperty('status', 'warn');
    await expect(verdict({ '/': html(`<p>${LONG}</p><script src="/app.js"></script>`) }))
      .resolves.toHaveProperty('status', 'fail');
  });

  it.each(['', 'en-GB', 'NL'])('fails when none is found, with lang="%s"', async (lang) => {
    await expect(verdict({ '/': home('', lang) })).resolves.toHaveProperty('status', 'fail');
  });

  it('fails a home page without a lang and with links to nothing but itself', async () => {
    await expect(verdict({ '/': { body: '<!doctype html><a href="/?p=1">x</a>', type: 'text/html' } }))
      .resolves.toHaveProperty('status', 'fail');
  });

  it('warns when none is found on a site in a language it does not know', async () => {
    await expect(verdict({ '/': home('<a href="/a">会社概要</a>', 'ja') })).resolves.toEqual({
      status: 'warn',
      message: `none of the about, contact and privacy pages was found, and the check does not know the language "ja": ${SITE}about answered 404; `
        + `${SITE}contact answered 404; ${SITE}privacy answered 404`,
    });
  });

  it.each([
    ['429', { status: 429 }, `${SITE}about answered 429`],
    ['500', { status: 500 }, `${SITE}about answered 500`],
    ['a rejected request', new Error('refused'), 'refused'],
    ['a page over 5 MB', { body: `<p>${'x'.repeat(5 * 1024 * 1024)}`, type: 'text/html' }, `${SITE}about is larger than 5 MB`],
  ])('throws for %s when the verdict depends on it', async (_name, answer, reason) => {
    await expect(verdict({ ...SITE_OF_THREE, '/about': answer })).rejects.toThrow(reason);
  });

  it('warns beside an unread page when another is missing', async () => {
    await expect(verdict({ ...SITE_OF_THREE, '/about': { status: 500 }, '/privacy': { status: 404 } }))
      .resolves.toHaveProperty('status', 'warn');
    await expect(verdict({ '/': home('', 'ja'), '/about': { status: 500 }, '/contact': { status: 500 } }))
      .resolves.toHaveProperty('status', 'warn');
  });

  it('throws when nothing was found and one page was not read', async () => {
    await expect(verdict({ '/': home(''), '/about': { status: 503 } })).rejects.toThrow('answered 503');
  });

  it('takes the links that name a page best, not the first', async () => {
    const posts = '<a href="/p/1">Teams in 2026: what changed</a><a href="/p/2">Help! My build broke</a>'
      + '<a href="/p/3">Privacy sandbox is dead</a><a href="/p/4">Helpful tools</a><a href="/p/5">Company news</a>';
    const { finding } = await withRequests({
      ...SITE_OF_THREE,
      '/': home(`${posts}<footer><a href="/about">About</a><a href="/contact">Contact us</a><a href="/x">Privacy Policy</a></footer>`),
      '/x': text('Privacy'),
    });
    expect(finding).toEqual({
      status: 'pass', message: `found about (${SITE}about), contact (${SITE}contact), privacy (${SITE}x)`,
    });
  });

  it('prefers, of links that rank the same, one in a menu and then one that answers', async () => {
    const { finding } = await withRequests({
      ...SITE_OF_THREE,
      '/': home('<a href="/p/about">About</a><nav><a href="/gone/about">About</a><a href="/about">About</a></nav>'
        + '<a href="/contact">Contact</a><a href="/privacy">Privacy</a>'),
    });
    expect(finding.status).toBe('pass');
    expect(finding.message).toContain(`about (${SITE}about)`);
  });

  const ABOUTS = [1, 2, 3, 4, 5].map((n) => `<a href="/a${n}">About</a>`).join('');

  it('names the first link when neither the first four nor the usual address has the page', async () => {
    const { finding, asked } = await withRequests({ ...SITE_OF_THREE, '/': home(ABOUTS), '/about': { status: 404 } });
    expect(finding.message).toContain(`about (${SITE}a1 answered 404)`);
    expect(asked).toEqual(expect.arrayContaining([`${SITE}a4`, `${SITE}about`]));
    expect(asked).not.toContain(`${SITE}a5`);
  });

  it('asks the usual address after links that lead nowhere', async () => {
    await expect(verdict({ ...SITE_OF_THREE, '/': home(ABOUTS) })).resolves.toHaveProperty('status', 'pass');
  });

  it('prefers a link that names the page over a shorter name that can mean another', async () => {
    const short = html('<p>Hub</p>');
    const { finding } = await withRequests({
      '/': home('<footer><a href="/legal">Legal</a><a href="/privacy-policy">Privacy policy</a><a href="/team">Team</a>'
        + '<a href="/about-us">About us</a><a href="#contact">Contact</a></footer>'),
      '/legal': short, '/team': short, '/about-us': text('About'), '/privacy-policy': text('Privacy'),
    });
    expect(finding).toEqual({
      status: 'warn',
      message: `found about (${SITE}about-us), privacy (${SITE}privacy-policy); `
        + 'missing or short: contact (the home page has only a section for it, #contact)',
    });
  });

  it.each([
    ['a short imprint before a full page', '<a href="/impressum.html">Impressum</a><a href="/ueber-uns.html">Über uns</a>',
      { '/impressum.html': html('<p>Hub</p>'), '/ueber-uns.html': text('Wir') }],
    ['a page that is gone', '<a href="/company">Company</a><a href="/about-us">About us</a>', { '/about-us': text('Us') }],
    ['a link home', '<a href="/home">About</a><a href="/about-us">About us</a>', { '/home': { to: '/' }, '/about-us': text('Us') }],
    ['a page that cannot be read', '<a href="/a">About</a><a href="/about-us">About us</a>',
      { '/a': { status: 500 }, '/about-us': text('Us') }],
  ])('tries the next link after %s', async (_name, links, files) => {
    await expect(verdict({ ...SITE_OF_THREE, '/about': { status: 404 }, '/': home(links), ...files as Record<string, Canned> }))
      .resolves.toHaveProperty('status', 'pass');
  });

  it('warns about a site of one page that has the sections', async () => {
    const sections = `<nav><a href="#about">About</a><a href="/#contact">Get in touch</a></nav><section id="about">${LONG}</section>`
      + '<section id="contact"><form><input name="mail"></form></section>';
    await expect(verdict({ '/': home(sections) })).resolves.toEqual({
      status: 'warn',
      message: 'the home page has only sections for some of the about, contact and privacy pages: '
        + 'the home page has only a section for it, #about; the home page has only a section for it, #contact; '
        + `${SITE}privacy answered 404`,
    });
  });

  it.each(['<a href="#">About</a>', '<a href="#top">Top</a>', '<a href="/other#about">x</a>'])(
    'does not take %s for a section', async (link) => {
      await expect(verdict({ '/': home(link) })).resolves.toHaveProperty('status', 'fail');
    });

  it.each(['Aviso de privacidad', 'Cookie settings'])('takes %s as the privacy page', async (words) => {
    await expect(verdict({ ...SITE_OF_THREE, '/': home(`<a href="/x">${words}</a>`), '/x': text('P') }))
      .resolves.toHaveProperty('status', 'pass');
  });

  it('does not count a page found by address that is the page for a missing address', async () => {
    const lost = text('Page not found');
    const files = {
      '/': home(''), '/about': lost, '/contact': lost, '/privacy': lost, '/rollcall-missing-page-check-7f3a9c': lost,
    };
    const { finding, asked } = await withRequests(files);
    expect(finding.status).toBe('fail');
    expect(finding.message).toContain(`${SITE}about shows the same as an address that does not exist`);
    expect(asked).toHaveLength(5);
  });

  it.each([new Error('refused'), { status: 404 }, { body: 'no' }])(
    'counts a page found by address when the missing address gives nothing to compare', async (answer) => {
      await expect(verdict({ ...SITE_OF_THREE, '/': home(''), '/rollcall-missing-page-check-7f3a9c': answer }))
        .resolves.toHaveProperty('status', 'pass');
    });

  it('skips a home page that redirects to another site', async () => {
    await expect(verdict({ '/': { to: 'https://b.test/' }, 'https://b.test/': home('') })).resolves.toEqual({
      status: 'skip', message: `${SITE} redirects to https://b.test`,
    });
  });

  it('reads a home page on www', async () => {
    await expect(verdict({
      '/': { to: 'https://www.a.test/' }, 'https://www.a.test/': home(''),
    })).resolves.toHaveProperty('status', 'fail');
  });

  it('reads many open links, and addresses it cannot parse, in linear time', async () => {
    await expect(verdict({ '/': home(`<a href="http://[">About</a>${'<a href=/x>'.repeat(50_000)}`) }))
      .resolves.toHaveProperty('status', 'fail');
  });
});

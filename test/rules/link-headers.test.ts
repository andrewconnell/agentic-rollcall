import { describe, expect, it } from 'vitest';
import { judgePage, SITE } from './context.ts';

const run = (link?: string) => judgePage('link-headers', '<p>a</p>', link === undefined ? {} : { link });

describe('link-headers', () => {
  it('names the relation and the target of a link for agents', async () => {
    await expect(run('</.well-known/api-catalog>; rel="api-catalog"')).resolves.toEqual({
      status: 'pass', message: `${SITE} sends a Link header with rel="api-catalog" to /.well-known/api-catalog`,
    });
  });

  it.each([
    '<https://a.test/openapi>; rel=service-desc',
    '</docs>; rel="Service-Doc"',
    '</m>; rel="service-meta"',
    '</s>; rel="status"',
    '</d>; rel="describedby"',
    '</llms>; rel="llms-txt"',
    '</sitemap>; rel="sitemap"',
    '</find>; rel="search"',
    // as WordPress sends it
    '<https://a.test/wp-json/>; rel="https://api.w.org/"',
    // several links in one header, or several headers joined by a comma
    '</a.css>; rel=preload; as=style, </d>; rel="describedby"',
    '</p>; rel="next", </c>; title="a, b; rel=preload"; rel="api-catalog"',
    // several relations in one link
    '</d>; rel="canonical describedby"',
    '</p.md>; rel="alternate"; type="text/markdown"',
    '</p>; rel="alternate"; type="text/plain; charset=utf-8"',
    '</f>; rel="alternate"; type="application/rss+xml"',
    '</f>; rel="related"; type="application/linkset+json"',
    'page.json; rel=x, <feed.xml?v=1>; rel="alternate"',
    '<llms.txt>; rel="related"',
    '<a.yaml>; rel="x"',
    '<a.yml>; rel="x"',
    '<a.md>; rel="x"',
    '<https://cdn.test/.well-known/thing>; rel="x"',
    '<../.well-known/thing>; rel="x"',
    '</p.json>',
  ])('passes %s', async (link) => {
    await expect(run(link)).resolves.toMatchObject({ status: 'pass' });
  });

  it('fails a page without the header', async () => {
    await expect(run()).resolves.toEqual({ status: 'fail', message: `${SITE} sends no Link header` });
  });

  it.each([
    '</a.js>; rel="preload"; as="script"',
    '</data.json>; rel=preload; as=fetch',
    '</a.json>; rel="modulepreload", </b.md>; rel="prefetch"',
    '</a>; rel=prerender, <https://cdn.test>; rel=preconnect, <https://cdn.test>; rel=dns-prefetch',
    '</a.css>; rel=stylesheet; type="text/plain", </icon.xml>; rel=icon',
    '</p>; rel="canonical", </?p=1>; rel=shortlink',
    '</2>; rel=next, </0>; rel=prev, </1>; rel=first, </9>; rel=last',
    '</de/>; rel="alternate"; hreflang="de"; type="text/html", </amp>; rel=amphtml',
  ])('fails a header that only loads or orders: %s', async (link) => {
    await expect(run(link)).resolves.toEqual({
      status: 'fail', message: `${SITE} has only links that load or order pages: link: ${link}`,
    });
  });

  it.each([
    'nothing here',
    '',
    '</a>',
    '</a>; title="x"',
    '</a>; rel=preload, </b>',
    '</a>; rel="me"',
    '</a>; rel="shortcut icon"',
    'http://[; rel="x"',
    '<http://[/a.json>; rel="x"',
  ])('warns about %j', async (link) => {
    await expect(run(link)).resolves.toEqual({
      status: 'warn', message: `${SITE} has no link for agents that can be told: link: ${link}`,
    });
  });

  it('cuts a long target and header', async () => {
    const long = 'x'.repeat(500);
    for (const link of [`</${long}>; rel=search`, `</${long}>; rel=me`, `</${long}>; rel=next`]) {
      expect((await run(link)).message.length).toBeLessThan(320);
    }
  });
});

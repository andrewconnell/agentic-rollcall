import { describe, expect, it } from 'vitest';
import { judgePage, judgeUnread, SITE } from './context.ts';

const TEXT = `<p>${'a'.repeat(200)}</p>`;
const run = (html: string, over = {}) => judgePage('redirects-are-simple', html, {}, { response: over });
const status = async (html: string) => (await run(html)).status;
const script = (source: string) => `<script>${source}</script>`;
const meta = (content: string) => `<meta http-equiv="Refresh" content="${content}">`;
const hop = (from: string, to: string) => ({ from, to, status: 301 });
const moved = (...hops: ReturnType<typeof hop>[]) => ({ redirects: hops, finalUrl: hops.at(-1)!.to });

describe('redirects-are-simple', () => {
  it('passes a page that is there', async () => {
    await expect(run(TEXT)).resolves.toEqual({
      status: 'pass', message: `${SITE} is reached without a detour through another hostname or a script`,
    });
  });

  it('passes a redirect that keeps the hostname', async () => {
    await expect(run(TEXT, moved(hop('http://a.test/', SITE), hop(SITE, 'https://www.a.test/'))))
      .resolves.toMatchObject({ status: 'pass' });
  });

  it('warns for a hop to another hostname, one that comes back too', async () => {
    const away = moved(hop(SITE, 'https://b.test/'), hop('https://b.test/', SITE));
    await expect(run(TEXT, away)).resolves.toEqual({
      status: 'warn', message: `${SITE} redirects with 301 to another hostname: https://b.test/`,
    });
  });

  it.each([
    'location = "/new"', 'location.href="/new";', "window.location.href = '/new'", 'document.location = `/new`',
    'self.location.replace("/new")', '  "use strict";\n top.location.assign(\'https:\\/\\/b.test\\/\');',
    'window.location = "/new"\ninit()',
  ])('fails an empty page whose script is %s', async (source) => {
    expect(await status(script(source))).toBe('fail');
    expect(await status(TEXT + script(source))).toBe('pass');
  });

  it.each([
    'if (window.location.pathname === "/") { window.location.replace("/app") }',
    '(function(){ var x = 1; location.href = "/new"; })()',
  ])('warns for a short page whose script may send on: %s', async (source) => {
    await expect(run(`<div id=root></div>${script(source)}`)).resolves.toMatchObject({ status: 'warn' });
    expect(await status(TEXT + script(source))).toBe('pass');
  });

  it.each([
    'location.href = base + "/x"', 'location.href = "/x" + id', 'location = "/x"\n  + id', 'if (location.href == "/x") go()',
    'data.location = "/x"', 'window.location.replace("#/home")', "location.href = '#top';", 'location = `#/x`', 'const a = { location: "/x" }', 'location.reload()',
  ])('takes %s for no redirect', async (source) => {
    expect(await status(script(source))).toBe('pass');
  });

  it('runs neither a data script nor a linked one', async () => {
    expect(await status('<script type="application/ld+json">location="/x"</script>')).toBe('pass');
    expect(await status('<script src="/a.js">location="/x"</script>')).toBe('pass');
    expect(await status('<template><script>location="/x"</script></template>')).toBe('pass');
  });

  it.each(['0; url=/new', '5;URL=\'/new\'', '0, /new', '0.5 url = https://b.test/', '.1;/new'])(
    'fails an empty page with the refresh %s, and warns with text', async (content) => {
      expect(await status(meta(content))).toBe('fail');
      expect(await status(meta(content) + TEXT)).toBe('warn');
    });

  it.each(['6; url=/new', '300', '0', '0; url=', `0; url=${SITE}`, '0; url=#top', 'soon; url=/x', '0; url=http://['])(
    'does not count the refresh %s', async (content) => {
      expect(await status(meta(content))).toBe('pass');
    });

  it('does not count a refresh in noscript, nor another meta', async () => {
    expect(await status(`<noscript>${meta('0;url=/x')}</noscript>`)).toBe('pass');
    expect(await status('<meta name="refresh" content="0;url=/x"><meta http-equiv="refresh">')).toBe('pass');
  });

  it('reads a long script without backtracking', async () => {
    expect(await status(script(`location.href = "${'\\a'.repeat(500_000)}`))).toBe('pass');
    expect(await status(script(`location${' '.repeat(500_000)}`))).toBe('pass');
  });

  it('judges a redirect to another origin by its hops', async () => {
    const at = (to: string) => judgeUnread('redirects-are-simple', moved(hop(SITE, to)));
    await expect(at('https://www.a.test/')).resolves.toEqual({
      status: 'pass', message: `${SITE} redirects to https://www.a.test/ under the same hostname`,
    });
    await expect(at('http://a.test/')).resolves.toMatchObject({ status: 'pass' });
    await expect(at('https://b.test/')).resolves.toMatchObject({ status: 'warn' });
  });

  it('leaves any other unread answer to the engine', async () => {
    await expect(judgeUnread('redirects-are-simple', { status: 404 })).resolves.toBeNull();
    await expect(judgeUnread('redirects-are-simple', moved(hop(SITE, `${SITE}x`)))).resolves.toBeNull();
    await expect(judgeUnread('redirects-are-simple', { url: 'https://b.test/' })).resolves.toBeNull();
  });
});

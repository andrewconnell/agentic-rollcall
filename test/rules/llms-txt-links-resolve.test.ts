import { describe, expect, it, vi } from 'vitest';
import { context, judge, SITE, type Canned } from './context.ts';
import { CHECKS } from '../../src/rules/index.ts';

const list = (addresses: string[]): string => addresses.map((each) => `- [a](${each})`).join('\n');
const numbered = (count: number, base = '/p'): string[] => Array.from({ length: count }, (_, i) => `${base}${i}`);
const served = (addresses: string[]): Record<string, Canned> =>
  Object.fromEntries(addresses.map((each) => [each, {}]));

const run = (addresses: string[], files: Record<string, Canned> = {}) =>
  judge('llms-txt-links-resolve', { '/llms.txt': { body: list(addresses) }, ...files });

const URL_OF = `${SITE}llms.txt`;

describe('llms-txt-links-resolve', () => {
  it('tests no link in a comment', async () => {
    await expect(judge('llms-txt-links-resolve', {
      '/llms.txt': { body: '# T\n<!-- [old](/gone)\n[older](/lost) -->\n[a](/a)' }, '/a': {},
    })).resolves.toMatchObject({ status: 'pass', message: expect.stringContaining('0 of 1 links on the site') });
  });

  it('passes links that lead to pages, relative ones too', async () => {
    const answers = { '/p': {}, '/q': { status: 403 }, '/r': { status: 401 }, 'https://b.test/x': {} };
    await expect(run(['p', '/q#top', '/r', 'https://b.test/x', 'mailto:a@a.test', 'http://['], answers)).resolves.toEqual({
      status: 'pass',
      message: `${URL_OF}: 0 of 3 links on the site are broken (404 or 410), and 0 of 1 to other sites`,
    });
  });

  it('counts a link to a private address as unread, and does not ask it', async () => {
    const metadata = 'http://169.254.169.254/latest/meta-data';
    const { ctx, asked } = context({ '/llms.txt': { body: list(['/p', metadata]) }, '/p': {}, [metadata]: { status: 404 } });
    const check = CHECKS.get('llms-txt-links-resolve')!;
    expect(await (check.judges === 'site' && check.run(ctx))).toEqual({
      status: 'pass', message: `${URL_OF}: 0 of 1 links on the site are broken (404 or 410), and 0 of 0 to other sites; 1 not judged: http://169.254.169.254/latest/meta-data was not asked: it is not a public http(s) address`,
    });
    expect(asked).not.toContain(metadata);
  });

  it('asks each address once, without its fragment', async () => {
    const { ctx, asked } = context({ '/llms.txt': { body: list(['/p#a', '/p#b']) }, '/p': {} });
    const check = CHECKS.get('llms-txt-links-resolve')!;
    await (check.judges === 'site' && check.run(ctx));
    expect(asked).toEqual([URL_OF, `${SITE}p`]);
  });

  it('leaves out a link to a sign-in or an act, counts it with the reason, and never fails for it', async () => {
    const held = ['/delete-account', '/oauth2/v2/auth?client_id=1&response_type=code', 'https://idp.test/start?client_id=1'];
    const { ctx, asked } = context({ '/llms.txt': { body: list([...held, '/p']) }, '/p': {} });
    const check = CHECKS.get('llms-txt-links-resolve')!;
    await expect(check.judges === 'site' && check.run(ctx)).resolves.toEqual({
      status: 'pass', message: `${URL_OF}: 0 of 1 links on the site are broken (404 or 410), and 0 of 0 to other sites; `
        + `3 not judged: ${SITE}delete-account was not asked: its address holds "delete", and asking it could change something`,
    });
    expect(asked).toEqual([URL_OF, `${SITE}p`]);
    await expect(judge('llms-txt-links-resolve', { '/llms.txt': { body: list(held) } })).resolves.toHaveProperty('status', 'skip');
  });

  it('asks a page that only tells of a sign-in or an act', async () => {
    const paths = ['/docs/authorization', '/docs/delete-a-record', '/blog/how-to-verify-email', '/docs/auth', '/login'];
    const { ctx, asked } = context({ '/llms.txt': { body: list([...paths, '/logout', '/verify-email', '/account/delete']) } });
    const check = CHECKS.get('llms-txt-links-resolve')!;
    await (check.judges === 'site' && check.run(ctx));
    expect(asked).toEqual([URL_OF, ...paths.map((path) => new URL(path, SITE).href)]);
  });

  it('asks for the status of a link and not for its body', async () => {
    const { ctx } = context({ '/llms.txt': { body: list(['/p']) }, '/p': { body: 'a page' } });
    const get = vi.spyOn(ctx.fetcher, 'get');
    const check = CHECKS.get('llms-txt-links-resolve')!;
    await (check.judges === 'site' && check.run(ctx));
    expect(get).toHaveBeenCalledWith(`${SITE}p`, { body: false, redirects: false });
  });

  it('resolves links against the address that llms.txt is served from', async () => {
    await expect(judge('llms-txt-links-resolve', {
      '/llms.txt': { to: '/docs/llms.txt' }, '/docs/llms.txt': { body: list(['p']) }, '/docs/p': {},
    })).resolves.toMatchObject({ status: 'pass' });
  });

  it('fails when 10% of the links on the site are broken', async () => {
    const links = numbered(10);
    await expect(run(links, served(links.slice(1)))).resolves.toEqual({
      status: 'fail',
      message: `${URL_OF}: 1 of 10 links on the site are broken (404 or 410), and 0 of 0 to other sites: ${SITE}p0`,
    });
  });

  it('warns when fewer are broken', async () => {
    const links = numbered(11);
    await expect(run(links, { ...served(links.slice(1)), '/p0': { status: 410 } }))
      .resolves.toMatchObject({ status: 'warn', message: expect.stringContaining('1 of 11 links') });
  });

  it('warns when only a link to another site is broken', async () => {
    await expect(run(['/p', 'https://b.test/gone'], { '/p': {} })).resolves.toEqual({
      status: 'warn',
      message: `${URL_OF}: 0 of 1 links on the site are broken (404 or 410), and 1 of 1 to other sites: https://b.test/gone`,
    });
  });

  it('names the first 5 broken addresses', async () => {
    const { message } = await run(numbered(7));
    expect(message).toContain(`${SITE}p4`);
    expect(message).not.toContain(`${SITE}p5`);
  });

  it('leaves a link that could not be read out of the numbers, and says so', async () => {
    const files = { '/p': {}, '/q': { status: 503 }, 'https://b.test/x': { status: 429 }, '/r': new Error('reset') };
    await expect(run(['/p', '/q', '/r', 'https://b.test/x'], files)).resolves.toEqual({
      status: 'pass',
      message: `${URL_OF}: 0 of 1 links on the site are broken (404 or 410), and 0 of 0 to other sites; `
        + '3 could not be read',
    });
  });

  it('cannot judge when no link could be read', async () => {
    await expect(run(['/p', '/q'], { '/p': { status: 500 }, '/q': new Error('reset') }))
      .rejects.toThrow(`${SITE}p answered 500`);
    await expect(run(['/p'], { '/p': new Error('reset') })).rejects.toThrow('reset');
  });

  it('tests 50 links on the site and 20 elsewhere, spread over the file', async () => {
    const own = numbered(100);
    const other = numbered(21, 'https://b.test/o');
    const { ctx, asked } = context({ '/llms.txt': { body: list([...own, ...other]) } });
    const check = CHECKS.get('llms-txt-links-resolve')!;
    const finding = await (check.judges === 'site' ? check.run(ctx) : null);
    expect(finding!.message).toContain('tested 50 of 100 on the site and 20 of 21 elsewhere');
    expect(finding!.message).toContain('50 of 50 links on the site');
    expect(asked.filter((url) => url.startsWith(`${SITE}p`))).toEqual(
      numbered(50).map((_, i) => `${SITE}p${i * 2}`));
    expect(asked.filter((url) => url.startsWith('https://b.test/'))).toHaveLength(20);
  });

  it('tests 50 of 51 links', async () => {
    await expect(run(numbered(51))).resolves.toMatchObject({
      message: expect.stringContaining('tested 50 of 51 on the site and 0 of 0 elsewhere'),
    });
  });

  it.each([
    [{ status: 404 }, 'no llms.txt to read'],
    [{ body: '# T\nno links, [m](mailto:a@a.test)' }, 'no http(s) link'],
  ])('skips %o', async (answer, why) => {
    await expect(judge('llms-txt-links-resolve', { '/llms.txt': answer })).resolves.toMatchObject({
      status: 'skip', message: expect.stringContaining(why),
    });
  });
});

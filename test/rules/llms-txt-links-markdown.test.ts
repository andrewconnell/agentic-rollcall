import { describe, expect, it, vi } from 'vitest';
import { context, judge, SITE, type Answer, type Canned } from './context.ts';
import { CHECKS } from '../../src/rules/index.ts';

const list = (addresses: string[]): string => addresses.map((each) => `- [a](${each})`).join('\n');
const numbered = (count: number, base = '/p'): string[] => Array.from({ length: count }, (_, i) => `${base}${i}`);
const served = (addresses: string[], answer: Canned): Record<string, Canned> =>
  Object.fromEntries(addresses.map((each) => [each, answer]));

const MD: Answer = { body: '# Page', type: 'text/markdown' };
const HTML: Answer = { body: '<!doctype html><title>t</title>', type: 'text/html' };
const URL_OF = `${SITE}llms.txt`;

const run = (addresses: string[], files: Record<string, Canned> = {}) =>
  judge('llms-txt-links-markdown', { '/llms.txt': { body: list(addresses) }, ...files });

const ran = async (addresses: string[], files: Record<string, Canned> = {}) => {
  const { ctx, asked } = context({ '/llms.txt': { body: list(addresses) }, ...files });
  const check = CHECKS.get('llms-txt-links-markdown')!;
  if (check.judges !== 'site') throw new Error('not a site check');
  return { finding: await check.run(ctx), asked };
};

describe('llms-txt-links-markdown', () => {
  it('passes when 90% of the judged links give markdown', async () => {
    const links = numbered(10);
    await expect(run(links, { ...served(links, MD), '/p9': HTML })).resolves.toEqual({
      status: 'pass', message: `${URL_OF}: 9 of 10 links on the site give markdown`,
    });
  });

  it('warns below 90%', async () => {
    const links = numbered(9);
    await expect(run(links, { ...served(links, MD), '/p8': HTML })).resolves.toMatchObject({ status: 'warn' });
  });

  it('warns when half give markdown, and looks for no version', async () => {
    const { finding, asked } = await ran(['/a', '/b'], { '/a': MD, '/b': HTML });
    expect(finding.status).toBe('warn');
    expect(asked).toEqual([URL_OF, `${SITE}a`, `${SITE}b`]);
  });

  it('fails when fewer than half give markdown and no HTML page has a version', async () => {
    const links = ['/a', ...numbered(2)];
    await expect(run(links, { '/a': MD, ...served(numbered(2), HTML) })).resolves.toEqual({
      status: 'fail',
      message: `${URL_OF}: 1 of 3 links on the site give markdown, and no markdown version was found `
        + `for the HTML pages, such as ${SITE}p0`,
    });
  });

  it('warns when an HTML page behind a link has a markdown version', async () => {
    await expect(run(['/a', '/b'], { '/a': HTML, '/b': HTML, '/b.md': MD })).resolves.toEqual({
      status: 'warn',
      message: `${URL_OF}: 0 of 2 links on the site give markdown, but ${SITE}b.md is the markdown version of ${SITE}b`,
    });
  });

  const announcing = (href: string): Answer => ({
    body: `<!doctype html><link rel="alternate" type="text/markdown" href="${href}">`, type: 'text/html',
  });

  it('warns when an HTML page behind a link announces its markdown version', async () => {
    await expect(run(['/a'], { '/a': announcing('/raw?p=a'), '/raw?p=a': MD })).resolves.toEqual({
      status: 'warn',
      message: `${URL_OF}: 0 of 1 links on the site give markdown, `
        + `but ${SITE}raw?p=a is the markdown version of ${SITE}a`,
    });
  });

  it('finds the announced version when a usual address could not be read', async () => {
    const files = { '/a': announcing('/raw'), '/a.md': { status: 503 }, '/raw': MD };
    await expect(run(['/a'], files)).resolves.toMatchObject({ status: 'warn' });
  });

  it('asks no other site for an announced version, and fails one that is no markdown', async () => {
    const { finding, asked } = await ran(['/a', '/b'], {
      '/a': announcing('https://b.test/a.md'), '/b': announcing('/raw'), '/raw': HTML,
    });
    expect(finding.status).toBe('fail');
    expect(asked).toContain(`${SITE}raw`);
    expect(asked).not.toContain('https://b.test/a.md');
  });

  it('cannot judge when the announced version could not be read', async () => {
    await expect(run(['/a'], { '/a': announcing('/raw'), '/raw': { status: 503 } })).rejects.toThrow('raw answered 503');
  });

  it('fails a site that answers every address with one HTML shell', async () => {
    const links = ['/a', '/b.md'];
    const files = served(['/a', '/a.md', '/a/index.md', '/b.md', '/b.md.md', '/b.md/index.md'], HTML);
    await expect(run(links, files)).resolves.toMatchObject({ status: 'fail' });
  });

  it('asks a .md, .mdx or .txt address plainly, and any other for markdown', async () => {
    const seen = new Map<string, string | null>();
    const see = (path: string): Canned => (_, headers) => {
      seen.set(path, headers.get('accept'));
      return MD;
    };
    const paths = ['/a.md', '/b.MDX', '/c.txt', '/d', '/e.html'];
    await run(paths, Object.fromEntries(paths.map((path) => [path, see(path)])));
    expect([...seen.values()].map((accept) => accept === 'text/markdown')).toEqual([false, false, false, true, true]);
    expect(seen.get('/a.md')).toBeNull();
  });

  it('asks no body of a plain link that the server says is markdown', async () => {
    const { ctx } = context({ '/llms.txt': { body: list(['/a.md']) }, '/a.md': MD });
    const get = vi.spyOn(ctx.fetcher, 'get');
    const check = CHECKS.get('llms-txt-links-markdown')!;
    await (check.judges === 'site' && check.run(ctx));
    expect(get.mock.calls.slice(1)).toEqual([[`${SITE}a.md`, { body: false, redirects: false }]]);
  });

  it.each([
    [{ body: '# Page', type: 'text/plain' }, 'pass'],
    [{ body: '# Page', type: 'application/octet-stream' }, 'pass'],
    [{ body: '# Page', type: 'text/html' }, 'pass'],
    [HTML, 'fail'],
  ])('reads the start of a plain link to tell what %o is', async (answer, status) => {
    await expect(run(['/a.md'], { '/a.md': answer })).resolves.toMatchObject({ status });
  });

  it('counts no PDF, other type or error status', async () => {
    const files = {
      '/a.md': MD, '/f.pdf': { body: '%PDF', type: 'application/pdf' },
      '/g.txt': { status: 404 }, '/h': { status: 403 }, '/api.json': { body: '{}', type: 'application/json' },
      '/plain': { body: 'just words' },
    };
    await expect(run(['/a.md', '/f.pdf', '/g.txt', '/h', '/api.json', '/plain', '/gone.md'], files)).resolves.toEqual({
      status: 'pass', message: `${URL_OF}: 1 of 1 links on the site give markdown`,
    });
  });

  it('leaves out a link that could not be read, and says so', async () => {
    await expect(run(['/a', '/b', '/c'], { '/a': MD, '/b': { status: 503 }, '/c': new Error('reset') }))
      .resolves.toEqual({
        status: 'pass', message: `${URL_OF}: 1 of 1 links on the site give markdown; 2 could not be read`,
      });
  });

  it('cannot judge when no link was judged and one could not be read', async () => {
    await expect(run(['/a', '/b.md'], { '/a': { status: 429 }, '/b.md': { status: 500 } }))
      .rejects.toThrow(`${SITE}a answered 429`);
    await expect(run(['/a.md', '/b'], { '/a.md': new Error('reset') })).rejects.toThrow('reset');
  });

  it('cannot judge when a page could not be tried and none has a version', async () => {
    await expect(run(['/a'], { '/a': HTML, '/a.md': { status: 503 } })).rejects.toThrow('a.md answered 503');
  });

  it('tests at most 50 links and tries at most 10 pages, spread over the file', async () => {
    const links = numbered(100);
    const { finding, asked } = await ran(links, served(links, HTML));
    expect(finding.message).toContain('0 of 50 links on the site');
    expect(finding.message).toContain('tested 50 of 100');
    expect(asked.filter((url) => /\/p\d+$/.test(url))).toEqual(numbered(50).map((_, i) => `${SITE}p${i * 2}`));
    expect(asked.filter((url) => url.endsWith('.md') && !url.endsWith('/index.md')))
      .toEqual(numbered(10).map((_, i) => `${SITE}p${i * 10}.md`));
  });

  it.each([
    [{ status: 404 }, 'no llms.txt to read'],
    [{ body: '# T\n[a](https://b.test/a) [m](mailto:a@a.test)' }, 'no link on the site'],
    [{ body: '# T\n[a](/a.pdf)' }, 'no link on the site that leads to markdown or HTML'],
  ])('skips %o', async (answer, why) => {
    await expect(judge('llms-txt-links-markdown', { '/llms.txt': answer })).resolves.toMatchObject({
      status: 'skip', message: expect.stringContaining(why),
    });
  });
});

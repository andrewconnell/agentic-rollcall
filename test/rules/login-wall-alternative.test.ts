import { describe, expect, it } from 'vitest';
import { CHECKS } from '../../src/rules/index.ts';
import { context, SITE, type Canned } from './context.ts';

const GATED: Canned = { status: 401 };
const md = { body: '# Title', type: 'text/markdown' };
const urls = (count: number) => Array.from({ length: count }, (_, i) => `${SITE}p${i}`);
const gated = (count: number): Record<string, Canned> =>
  Object.fromEntries(urls(count).map((url) => [url, GATED]));

function run(files: Record<string, Canned>, pages: string[]) {
  const { ctx, asked } = context(files, pages);
  const check = CHECKS.get('login-wall-alternative')!;
  if (check.judges !== 'site') throw new Error('not a site check');
  return { asked, finding: check.run(ctx) };
}

describe('login-wall-alternative', () => {
  it('skips a site with no gated page, a 403 among them', async () => {
    await expect(run({ '/p0': {}, '/p1': { status: 403 } }, urls(2)).finding)
      .resolves.toEqual({ status: 'skip', message: 'none of 2 pages is behind a login' });
  });

  it('passes when every gated page has markdown, and does not ask for llms.txt', async () => {
    const { finding, asked } = run({ ...gated(2), '/p0.md': md, '/p1.md': md }, urls(2));
    await expect(finding).resolves.toEqual({
      status: 'pass', message: `2 of 2 pages behind a login have a markdown version, such as of ${SITE}p0`,
    });
    expect(asked).not.toContain(`${SITE}llms.txt`);
  });

  it('takes markdown that the page itself gives when asked', async () => {
    const page: Canned = (_agent, headers) => (headers.get('accept') === 'text/markdown' ? md : { status: 401 });
    await expect(run({ '/p0': page }, urls(1)).finding).resolves.toMatchObject({ status: 'pass' });
  });

  it('finds a page that is sent to a sign-in form', async () => {
    const files = { '/p0': { to: '/login' }, '/login': { body: '<input type=password>', type: 'text/html' } };
    // one that was not asked is known by its address alone
    await expect(run(files, urls(1)).finding).resolves.toMatchObject({ status: 'warn' });
    await expect(run({ ...files, '/p1': GATED }, urls(2)).finding).resolves.toMatchObject({ status: 'fail' });
    await expect(run({ '/p0': { to: '/docs/auth/x' } }, urls(1)).finding).resolves.toMatchObject({ status: 'skip' });
    await expect(run({ '/p0': { to: '/register' }, '/register': files['/login'] }, urls(1)).finding).resolves.toMatchObject({ status: 'fail' });
    await expect(run({ '/p0': { to: '/start' }, '/start': { body: '<p>no form</p>', type: 'text/html' } }, urls(1)).finding)
      .resolves.toMatchObject({ status: 'skip' });
  });

  it('warns when only some have markdown', async () => {
    await expect(run({ ...gated(2), '/p0.md': md }, urls(2)).finding).resolves.toMatchObject({ status: 'warn' });
  });

  it('warns when there is only an llms.txt', async () => {
    await expect(run({ ...gated(1), '/llms.txt': { body: '# T' } }, urls(1)).finding).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining(`${SITE}llms.txt is served`),
    });
  });

  it('fails when there is neither', async () => {
    await expect(run(gated(1), urls(1)).finding).resolves.toMatchObject({
      status: 'fail', message: expect.stringContaining('0 of 1 pages'),
    });
  });

  it('tests the first 10 gated pages', async () => {
    const { finding, asked } = run(gated(12), urls(12));
    await expect(finding).resolves.toMatchObject({ message: expect.stringContaining('0 of 10 pages') });
    expect(asked).toContain(`${SITE}p9.md`);
    expect(asked).not.toContain(`${SITE}p10.md`);
  });

  it('leaves out a page that could not be read', async () => {
    const files = { '/p0': new Error('reset'), '/p1': { status: 503 }, '/p2': {} };
    await expect(run(files, urls(3)).finding).resolves.toMatchObject({ status: 'skip' });
    await expect(run({ '/p0': new Error('reset'), '/p1': { status: 503 } }, urls(2)).finding).rejects.toThrow('reset');
  });

  it('does not fail when the markdown of a page could not be asked for', async () => {
    const files = { ...gated(2), '/p0.md': new Error('reset'), '/p0/index.md': {} };
    await expect(run(files, urls(2)).finding).rejects.toThrow('reset');
    await expect(run({ ...files, '/p1.md': md }, urls(2)).finding).resolves.toMatchObject({ status: 'warn' });
    await expect(run({ ...gated(1), '/p0.md': new Error('reset') }, urls(1)).finding).rejects.toThrow('reset');
  });
});

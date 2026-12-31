import { describe, expect, it } from 'vitest';
import { judgeCopy, PAGE } from './copy.ts';
import { judgePage, judgeUnread, SITE, type Canned } from './context.ts';

const INDEX: Record<string, Canned> = { '/llms.txt': { body: '# A' } };
const judge = (text: string, files: Record<string, Canned> = INDEX) =>
  judgeCopy('llms-txt-pointer-markdown', text, files);
const fill = (length: number): string => 'x'.repeat(length);

describe('llms-txt-pointer-markdown', () => {
  it.each([
    'Index: /llms.txt.', 'See [index](llms.txt)', '[index](https://b.test/docs/llms.txt?v=1)', '<!-- /llms.txt -->',
    '[i]: ./llms.txt',
  ])('passes %j near the start', async (line) => {
    await expect(judge(`# a\n> ${line}\n${fill(60_000)}`)).resolves.toEqual({
      status: 'pass', message: `${PAGE}.md points to llms.txt near its start`,
    });
  });

  it.each([[5_000, 'pass'], [5_001, 'warn']])('judges a pointer after %i characters as %s', async (before, status) => {
    await expect(judge(`${fill(before - 1)}\n/llms.txt\n${fill(40_000)}`)).resolves.toMatchObject({ status });
  });

  it('counts the first 10% as near', async () => {
    await expect(judge(`${fill(6_000)}\n/llms.txt\n${fill(60_000)}`)).resolves.toMatchObject({ status: 'pass' });
  });

  it('warns about a late pointer', async () => {
    await expect(judge(`${fill(60_000)}\n/llms.txt`)).resolves.toEqual({
      status: 'warn', message: `${PAGE}.md points to llms.txt only after 60001 characters`,
    });
  });

  it('warns about a pointer that is only in code', async () => {
    await expect(judge('# a\n```\ncurl /llms.txt\n```')).resolves.toEqual({
      status: 'warn', message: `${PAGE}.md has /llms.txt only in code`,
    });
  });

  it('warns about the name alone', async () => {
    await expect(judge('# a\nWe publish an llms.txt file.')).resolves.toEqual({
      status: 'warn', message: `${PAGE}.md names llms.txt, but gives no path or link to it`,
    });
  });

  it.each(['# a', '# a\n/llms.txtx', '# a\nmy-llms.txt and llms-full.txt', '[x](/llms.txt-old)'])(
    'fails %j', async (text) => {
      await expect(judge(text)).resolves.toEqual({ status: 'fail', message: `${PAGE}.md does not mention llms.txt` });
    },
  );

  it.each([[{ status: 404 }], [{ body: '' }]])('skips when llms.txt answers %o', async (answer) => {
    await expect(judge('# a', { '/llms.txt': answer })).resolves.toMatchObject({
      status: 'skip', message: expect.stringContaining(`no llms.txt to point to: ${SITE}llms.txt`),
    });
  });

  it('skips without llms.txt before it looks for markdown', async () => {
    await expect(judgePage('llms-txt-pointer-markdown', '<p>a</p>', {}, {
      url: PAGE, files: { '/a.md': new Error('reset') },
    })).resolves.toMatchObject({ status: 'skip' });
  });

  it('skips a page without a markdown version', async () => {
    await expect(judgePage('llms-txt-pointer-markdown', '<p>a</p>', {}, { url: PAGE, files: INDEX }))
      .resolves.toEqual({ status: 'skip', message: `${PAGE} has no markdown version` });
  });

  it('skips a listed markdown file without llms.txt', async () => {
    await expect(judgeUnread('llms-txt-pointer-markdown', {
      url: `${SITE}b.md`, finalUrl: `${SITE}b.md`, body: '# b', headers: new Headers({ 'content-type': 'text/markdown' }),
    })).resolves.toMatchObject({ status: 'skip' });
  });
});

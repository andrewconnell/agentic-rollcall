import { describe, expect, it } from 'vitest';
import { judgeCopy, PAGE } from './copy.ts';
import { judgePage, judgeUnread, SITE } from './context.ts';

describe('markdown-size', () => {
  it.each([
    [50_000, 'pass'], [50_001, 'warn'], [100_000, 'warn'], [100_001, 'fail'],
  ])('judges %i characters as %s', async (length, status) => {
    await expect(judgeCopy('markdown-size', 'x'.repeat(length - 4) + '\n# a')).resolves.toEqual({
      status, message: `${PAGE}.md has ${length} characters of markdown`,
    });
  });

  it('counts code points', async () => {
    await expect(judgeCopy('markdown-size', `# a\n${'\u{1F600}'.repeat(49_996)}`)).resolves.toMatchObject({ status: 'pass' });
  });

  it('skips a page without a markdown version', async () => {
    await expect(judgePage('markdown-size', '<h1>a</h1>', {}, { url: PAGE })).resolves.toEqual({
      status: 'skip', message: `${PAGE} has no markdown version`,
    });
  });

  it('judges a listed markdown file', async () => {
    const url = `${SITE}b.md`;
    await expect(judgeUnread('markdown-size', {
      url, finalUrl: url, body: '# b', headers: new Headers({ 'content-type': 'text/markdown' }),
    })).resolves.toMatchObject({ status: 'pass' });
  });
});

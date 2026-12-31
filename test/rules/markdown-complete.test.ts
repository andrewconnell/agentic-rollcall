import { describe, expect, it } from 'vitest';
import { judgeCopy, md, PAGE } from './copy.ts';
import { judgePage, SITE, type Canned } from './context.ts';

const NEXT = `${PAGE}?page=2`;
const second: Record<string, Canned> = { [NEXT]: md('# part two') };
const judge = (text: string, files: Record<string, Canned> = second) => judgeCopy('markdown-complete', text, files);
const late = (link: string): string => `# a\n${'word '.repeat(12_000)}\n${link}\n${'word '.repeat(1_200)}`;

describe('markdown-complete', () => {
  it('passes a page with no sign of a missing part', async () => {
    await expect(judge('# a\nStep 2 of 5\nPage 5 of 5\n[b](https://a.test/b?page=2)')).resolves.toEqual({
      status: 'pass', message: `${PAGE}.md shows no sign that a part is missing`,
    });
  });

  it.each([`${PAGE}?page=2`, `${PAGE}.md?p=2`, `${PAGE}/page/2`, 'https://www.a.test/a/index.md?offset=20', `${PAGE}?cursor=abc`])(
    'passes an early full link to the next part at %s', async (address) => {
      await expect(judge(`# a\n[Next](${address})`, { [address]: md('# part two') })).resolves.toEqual({
        status: 'pass', message: `${PAGE}.md links its next part at ${address}, which is markdown`,
      });
    },
  );

  it.each(['?page=1', '?offset=0', '/page/1', '?q=2', '#page=2'])('takes %s for no next part', async (end) => {
    await expect(judge(`# a\n[x](${PAGE}${end})`, {})).resolves.toMatchObject({ status: 'pass' });
  });

  it.each(['http://[', 'mailto:a@a.test?page=2', 'ftp://a.test/a?page=2'])('reads no next part in %s', async (address) => {
    await expect(judge(`# a\n[x](${address})`, {})).resolves.toMatchObject({ status: 'pass' });
  });

  it('passes a part that links back to the one before', async () => {
    const url = `${PAGE}?page=2`;
    await expect(judgePage('markdown-complete', '<p>a</p>', {}, {
      url, files: { [url]: md(`# two\n[Back](${PAGE}?page=1)`) },
    })).resolves.toMatchObject({ status: 'pass' });
  });

  it('passes a rel=next to another page', async () => {
    const link = { link: `<${NEXT}>; rel="prev", <${SITE}b.md>; rel="next"` };
    await expect(judge('# a', { '/a.md': md('# a', link) })).resolves.toMatchObject({ status: 'pass' });
  });

  it.each([
    ['late', late(`[Next](${NEXT})`)], ['relative', '# a\n[Next](?page=2)'],
  ])('warns about a link that is %s', async (_, text) => {
    const files = { [NEXT]: md('# part two'), [`${PAGE}.md?page=2`]: md('# part two') };
    await expect(judge(text, files)).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('only as a relative or late link'),
    });
  });

  it('warns about a next part that only the header names', async () => {
    const link = { link: `<${NEXT}>; rel="next"` };
    await expect(judge('# a', { '/a.md': md('# a', link), ...second })).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('only in the Link header'),
    });
  });

  it('takes the link of the text before that of the header', async () => {
    const link = { link: `<${PAGE}?page=9>; rel="next"` };
    await expect(judge(`# a\n[n](${NEXT})`, { '/a.md': md(`# a\n[n](${NEXT})`, link), ...second }))
      .resolves.toMatchObject({ status: 'pass' });
  });

  // a link to a page of a list looks the same, so what is no markdown counts only when the text calls it a part
  it.each([
    ['an HTML page', { body: '<!doctype html><p>x</p>', type: 'text/html' }], ['status 403', { status: 403 }],
    ['status 404', { status: 404 }], ['no markdown', { body: '{}', type: 'application/json' }],
  ])('passes a list whose link to its second page answers %s', async (_, answer) => {
    for (const text of ['2', 'Next', 'Next page', 'Older posts']) {
      const address = `${PAGE}/page/2`;
      await expect(judge(`# Posts\n[${text}](${address})`, { [address]: answer })).resolves.toMatchObject({ status: 'pass' });
      const link = { link: `<${address}>; rel="next"` };
      await expect(judge('# Posts', { '/a.md': md('# Posts', link), [address]: answer })).resolves.toMatchObject({ status: 'pass' });
    }
  });

  it.each([
    '[Next part](/a/page/2)', '[Part 2](/a/page/2)', '[Continue reading](/a/page/2)', '[The rest of this page](/a/page/2)',
    'Page 1 of 3\n[2](/a/page/2)', '[1](/a/page/2) and [Part 3](/a/page/3)',
  ])('counts the link of %j, whatever it answers', async (text) => {
    const html: Canned = { body: '<!doctype html><p>x</p>', type: 'text/html' };
    await expect(judge(`# a\n${text}`, { '/a/page/2': html, '/a/page/3': html })).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('not the next part in markdown'),
    });
  });

  it('counts a link to a markdown file that is gone', async () => {
    await expect(judge(`# a\n[2](${PAGE}/page/2.md)`, {})).resolves.toMatchObject({ status: 'fail' });
  });

  it('warns when the link answers with the first part again', async () => {
    const text = `# a\n[n](${NEXT})`;
    await expect(judge(text, { [NEXT]: md(text) })).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('not the next part in markdown'),
    });
  });

  it.each([
    ['an HTML page', { body: '<!doctype html><p>x</p>', type: 'text/html' }],
    ['status 403', { status: 403 }],
    ['no markdown', { body: '{}', type: 'application/json' }],
  ])('warns when the link answers %s', async (_, answer) => {
    await expect(judge(`# a\n[Next part](${NEXT})`, { [NEXT]: answer })).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('not the next part in markdown'),
    });
  });

  it.each([[{ status: 404 }, 'answers 404'], [{ status: 410 }, 'answers 410'], [{ body: ' \n' }, 'answers with an empty body']])(
    'fails when the link answers %o', async (answer, how) => {
      await expect(judge(`# a\n[Next part](${NEXT})`, { [NEXT]: answer })).resolves.toEqual({
        status: 'fail', message: `${PAGE}.md links its next part at ${NEXT}, which ${how}`,
      });
    },
  );

  it.each([{ status: 429 }, { status: 500 }, new Error('reset')])('throws for %o', async (answer) => {
    await expect(judge(`# a\n[n](${NEXT})`, { [NEXT]: answer })).rejects.toThrow();
  });

  it('asks a markdown address plainly and another for markdown', async () => {
    const accepted: Array<string | null> = [];
    const next: Canned = (_, headers) => { accepted.push(headers.get('accept')); return { body: '# 2', type: 'text/markdown' }; };
    await judge(`# a\n[n](${NEXT})`, { [NEXT]: next });
    await judge(`# a\n[n](${PAGE}.md?page=2)`, { [`${PAGE}.md?page=2`]: next });
    expect(accepted[0]).toBe('text/markdown');
    expect(accepted[1]).not.toBe('text/markdown');
  });

  it.each([
    'Page 1 of 5', '> **Note:** Page 1 of 5', '## Showing 10 of 1,200 results', 'Showing the first 50 of 90',
    '_Showing 1-10 of 50_', 'Displaying results 1 to 10 of 50', '| Showing 10 items of 20 |',
  ])('warns about %j without a link', async (line) => {
    await expect(judge(`# a\n${line}`)).resolves.toEqual({
      status: 'warn', message: `${PAGE}.md says at line 2 that there is more, and links no next part: ${line}`,
    });
  });

  it.each(['The Page 1 of 5 label', 'Showing 50 of 50', '```\nPage 1 of 5\n```', 'Page 1 of'])(
    'takes %j for no sign', async (line) => {
      await expect(judge(`# a\n${line}`)).resolves.toMatchObject({ status: 'pass' });
    },
  );
});

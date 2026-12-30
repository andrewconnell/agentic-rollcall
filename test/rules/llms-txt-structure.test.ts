import { describe, expect, it } from 'vitest';
import { HUGE, judge } from './context.ts';

const run = (answer: Parameters<typeof judge>[1][string]) => judge('llms-txt-structure', { '/llms.txt': answer });
const GOOD = '\n# Title\r\n\n> Summary.\n\n## Docs\n\n### More\n- [A [new]](https://a.test/a): a\n';

describe('llms-txt-structure', () => {
  it('passes one title, a summary and a section with a link', async () => {
    await expect(run({ body: GOOD })).resolves.toEqual({
      status: 'pass', message: 'https://a.test/llms.txt has a title, a summary and a section of links',
    });
  });

  it('does not count headings inside a code fence', async () => {
    await expect(run({ body: `${GOOD}\n\`\`\`sh\n# comment\n~~~\n\`\`\`\n~~~\n# more\n~~~\n` }))
      .resolves.toMatchObject({ status: 'pass' });
  });

  it.each([
    ['# T\n> S\n', 'no "## " section with a link'],
    ['# T\n> S\n## Docs\nplain (text) [x] (y)\n', 'no "## " section with a link'],
    ['# T\n> S\n- [A](/a)\n## Docs\n', 'no "## " section with a link'],
    ['# T\n## Docs\n- [A](/a)\n', 'no "> " summary'],
    ['# T\n## Docs\n> S\n- [A](/a)\n', 'no "> " summary'],
    ['Intro\n# T\n> S\n## Docs\n- [A](/a)\n', 'does not start with its "# " title'],
  ])('warns on %j', async (body, why) => {
    const finding = await run({ body });
    expect(finding.status).toBe('warn');
    expect(finding.message).toContain(why);
  });

  it.each([
    ['## Docs\n- [A](/a)\n', 'has no "# " heading'],
    ['# T\n# U\n## Docs\n- [A](/a)\n', 'has 2 "# " headings'],
  ])('fails %j', async (body, why) => {
    await expect(run({ body })).resolves.toEqual({ status: 'fail', message: `https://a.test/llms.txt ${why}` });
  });

  it.each([
    [{ status: 404 }, 'answered 404'],
    [{ body: '<!doctype html>' }, 'is HTML, not a text file'],
    [{ body: '' }, 'is empty'],
  ])('skips %o', async (answer, why) => {
    await expect(run(answer)).resolves.toEqual({
      status: 'skip', message: `no llms.txt to read: https://a.test/llms.txt ${why}`,
    });
  });

  it('reads a text file that is labelled HTML', async () => {
    await expect(run({ body: GOOD, type: 'text/html' })).resolves.toMatchObject({ status: 'pass' });
  });

  it.each([429, 500, 503])('cannot judge a site that answers %i', async (status) => {
    await expect(run({ status })).rejects.toThrow(`https://a.test/llms.txt answered ${status}`);
  });

  it('cannot judge a file over 5 MB or a failed request', async () => {
    await expect(run(HUGE)).rejects.toThrow('https://a.test/llms.txt is larger than 5 MB');
    await expect(run(new Error('reset'))).rejects.toThrow('reset');
  });
});

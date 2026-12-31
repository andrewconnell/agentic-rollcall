import { describe, expect, it } from 'vitest';
import { judgeCopy, md, PAGE } from './copy.ts';
import { judgePage, SITE, type Canned } from './context.ts';

const judge = (text: string, files: Record<string, Canned> = {}) =>
  judgeCopy('markdown-links-portable', text, files);
const links = (...addresses: string[]): string => `# a\n${addresses.map((each) => `- [x](${each})`).join('\n')}`;
const ok: Canned = md('# ok');
const elsewhere = (count: number): string[] => Array.from({ length: count }, (_, index) => `https://b.test/${index}`);
const shell: Canned = { body: '<!doctype html><title>app</title>', type: 'text/html' };

describe('markdown-links-portable', () => {
  it('passes links with a full address that answer', async () => {
    await expect(judge(links(`${SITE}b.md`, `${SITE}c#top`, 'https://b.test/x'), { '/b.md': ok, '/c': {} })).resolves.toEqual({
      status: 'pass', message: `${PAGE}.md: 3 links, all with a full address; 0 of 2 tested on the site are broken`,
    });
  });

  it('passes a page with no link to judge', async () => {
    const text = links('#a', 'mailto:a@a.test', 'vscode:x', '{{base}}/a', '/a/<id>', '$URL', 'a@a.test', '<>');
    await expect(judge(text)).resolves.toEqual({ status: 'pass', message: `${PAGE}.md has no link to judge` });
  });

  it('warns about root-relative addresses', async () => {
    await expect(judge(links('/b', '//b.test/c'), { '/b': {} })).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining("2 start at the site's root, such as /b"),
    });
  });

  it.each(['./b', '../b', 'b/c', 'b.md', 'b.html#x', 'b.mdx?v=1'])('takes %s for path-relative', async (address) => {
    await expect(judge(links(address, './z'), { '/b': {}, '/z': {} })).resolves.toMatchObject({
      status: 'fail', message: expect.stringContaining('2 depend on the folder of the page'),
    });
  });

  it('only warns about one path-relative link', async () => {
    await expect(judge(links('./b'), { '/b': {} })).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('1 depend on the folder of the page, such as ./b'),
    });
  });

  it.each([[18, 'fail'], [19, 'warn']])('judges 2 path-relative links beside %i others as %s', async (others, status) => {
    await expect(judge(links('./b', './c', ...elsewhere(others)), { '/b': {}, '/c': {} }))
      .resolves.toMatchObject({ status });
  });

  it.each(['[text](url) makes a link', '[x](?page=2)', '[x](quickstart)'])('only warns about %s', async (text) => {
    await expect(judge(`# a\n${text}`)).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('1 are no full address'),
    });
  });

  it('judges each address once and leaves code alone', async () => {
    const text = `${links(...elsewhere(1))}\n- [y](https://b.test/0)\n\`[z](./no)\`\n\n\`\`\`\n[z](./no)\n\`\`\``;
    await expect(judge(text)).resolves.toMatchObject({ status: 'pass', message: expect.stringContaining('1 links') });
  });

  const MISSING = '/rollcall-missing-page-check-7f3a9c.md';

  it('takes the answer for no file at a markdown address for broken', async () => {
    await expect(judge(links(`${SITE}b.md`), { '/b.md': shell, [MISSING]: shell })).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining(`1 of 1 tested on the site are broken: ${SITE}b.md`),
    });
  });

  it.each(['<!-- note -->\n# B', '<div>\n\n# B\n\n</div>'])('only warns about a file served as HTML that starts %j', async (body) => {
    const file: Canned = { body, type: 'text/html' };
    await expect(judge(links(`${SITE}b.md`, `${SITE}c.md`), { '/b.md': file, '/c.md': file, [MISSING]: shell }))
      .resolves.toMatchObject({
        status: 'warn', message: expect.stringContaining('0 of 2 tested on the site are broken; 2 markdown addresses'),
      });
  });

  it('warns when a markdown address leads to a web page', async () => {
    await expect(judge(links(`${SITE}b.mdx`), { '/b.mdx': { to: '/b' }, '/b': shell })).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('1 markdown addresses lead to a web page'),
    });
  });

  it.each([
    [1, 'warn'], [3, 'fail'],
  ])('judges %i broken of 5 links', async (broken, status) => {
    const addresses = [1, 2, 3, 4, 5].map((index) => `${SITE}p${index}`);
    const files = Object.fromEntries(addresses.slice(broken).map((each) => [each, {}]));
    await expect(judge(links(...addresses), files)).resolves.toMatchObject({ status });
  });

  it('fails when 2 of 4 are broken', async () => {
    const files = { '/b': { status: 410 }, '/d': {}, '/e': {} };
    await expect(judge(links(`${SITE}b`, `${SITE}c`, `${SITE}d`, `${SITE}e`), files)).resolves.toMatchObject({ status: 'fail' });
  });

  it('warns when 2 of 5 are broken', async () => {
    const files = { '/d': {}, '/e': {}, '/f': {} };
    await expect(judge(links(`${SITE}b`, `${SITE}c`, `${SITE}d`, `${SITE}e`, `${SITE}f`), files))
      .resolves.toMatchObject({ status: 'warn' });
  });

  it('keeps the verdict on the form when no link can be read', async () => {
    const files = { '/b': new Error('reset'), '/c': { status: 429 }, '/d.md': { status: 500 } };
    await expect(judge(links(`${SITE}b`, `${SITE}c`, `${SITE}d.md`), files)).resolves.toEqual({
      status: 'pass', message: `${PAGE}.md: 3 links, all with a full address; 0 of 0 tested on the site are broken; 3 could not be read`,
    });
  });

  it('tests at most 5 links, and none of another site', async () => {
    const asked: string[] = [];
    const file = (index: number): Canned => () => { asked.push(String(index)); return {}; };
    const addresses = Array.from({ length: 12 }, (_, index) => `${SITE}p${index}`);
    const files = Object.fromEntries(addresses.map((each, index) => [each, file(index)]));
    await judge(links(...addresses, 'https://b.test/'), files);
    expect(asked).toHaveLength(5);
  });

  it('resolves a link against the address of the copy', async () => {
    const found = await judgePage('markdown-links-portable', '<p>a</p>', {}, {
      url: `${SITE}docs/a/`, files: { '/docs/a/index.md': md(links('./b', ...elsewhere(20))), '/docs/a/b': {} },
    });
    expect(found).toMatchObject({ status: 'warn', message: expect.stringContaining('0 of 1 tested') });
  });
});

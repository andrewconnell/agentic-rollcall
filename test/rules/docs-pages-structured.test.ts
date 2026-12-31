import { describe, expect, it } from 'vitest';
import { judgePage, SITE } from './context.ts';

const url = `${SITE}docs/a`;
const GENERATOR = '<meta name="generator" content="Docusaurus">';
const run = (body: string, at = url) => judgePage('docs-pages-structured', `${GENERATOR}<body>${body}</body>`, {}, { url: at });
const text = (length: number): string => `<p>${'x'.repeat(length)}</p>`;
const heading = '<h2>a</h2>';
const SCRIPT = '<script src="/a.js"></script>';
const NAMED = '<pre class="language-bash">one\ntwo</pre>';
const BARE = '<pre>one\ntwo</pre>';

describe('docs-pages-structured', () => {
  it('skips what is not developer documentation', async () => {
    await expect(judgePage('docs-pages-structured', '<p>Menu</p>', {}, { url })).resolves.toMatchObject({ status: 'skip' });
    await expect(run(BARE, `${SITE}blog/a`)).resolves.toMatchObject({ status: 'skip' });
  });

  it.each([
    ['no code', heading + text(10)],
    ['role="heading"', '<div role="heading">a</div>'],
    ['half the code named', heading + NAMED + BARE],
    ['one shell line without a language', `${heading}<pre>npm install x</pre>`],
    ['a short landing page with a script and 200 characters', heading + text(198) + SCRIPT],
  ])('passes %s', async (_, body) => expect(run(body)).resolves.toMatchObject({ status: 'pass' }));

  it('counts a block of 2 lines or of 40 characters', async () => {
    await expect(run(`${heading}<pre>a<br>b</pre>`)).resolves.toMatchObject({ status: 'warn' });
    await expect(run(`${heading}<pre>${'x'.repeat(40)}</pre>`)).resolves.toMatchObject({ status: 'warn' });
    await expect(run(`${heading}<pre>${'x'.repeat(39)}</pre>`)).resolves.toMatchObject({ status: 'pass' });
  });

  it('warns when fewer than half of the code blocks name a language', async () => {
    await expect(run(heading + NAMED + BARE + BARE)).resolves
      .toMatchObject({ status: 'warn', message: expect.stringContaining('1 of 3') });
  });

  it('warns about little text with a script, and does not fail 20 characters', async () => {
    await expect(run(heading + text(17) + SCRIPT)).resolves.toMatchObject({ status: 'fail' });
    await expect(run(heading + text(18) + SCRIPT)).resolves.toMatchObject({ status: 'warn' });
    await expect(run(heading + text(197) + SCRIPT)).resolves.toMatchObject({ status: 'warn' });
    await expect(run(text(20) + SCRIPT)).resolves.toMatchObject({ status: 'warn' });
  });

  it('fails fewer than 20 characters with a script', async () => {
    await expect(run(text(19) + SCRIPT)).resolves.toMatchObject({ status: 'fail' });
    await expect(run(text(19))).resolves.toMatchObject({ status: 'warn' });
  });

  it('warns without a heading under 2,000 characters and fails from there', async () => {
    await expect(run(text(1999))).resolves.toMatchObject({ status: 'warn' });
    await expect(run(text(2000))).resolves.toMatchObject({ status: 'fail' });
    await expect(run(`<h1 hidden>a</h1>${text(2000)}`)).resolves.toMatchObject({ status: 'fail' });
  });
});

import { describe, expect, it } from 'vitest';
import { judgePage, SITE } from './context.ts';

const judge = (html: string) => judgePage('bulk-data-kept-out', html);

// 1,000 characters for each, with no run of them in the base64 alphabet
const prose = (thousands: number): string => `<p>${'word word '.repeat(100 * thousands)}</p>`;

// a table of `rows` data rows, about `size` characters of text in all
const table = (rows: number, size: number, attributes = ''): string =>
  `<table${attributes}><tr><th>id</th><th>v</th></tr>${
    `<tr><td>${'x '.repeat(size / rows / 2 - 1)}</td><td>1</td></tr>`.repeat(rows)}</table>`;

const json = (size: number): string => JSON.stringify({ data: 'a b '.repeat(size / 4) });
const base64 = (size: number): string => 'aB3+'.repeat(size / 4);

describe('bulk-data-kept-out', () => {
  it('passes a page of 50,000 characters or fewer, whatever fills it', async () => {
    await expect(judge(table(100, 40_000))).resolves.toMatchObject({ status: 'pass' });
  });

  it.each([
    ['prose', prose(120)],
    ['data that is half of it or less', prose(70) + table(100, 60_000)],
  ])('passes a large page of %s', async (_, html) => {
    await expect(judge(html)).resolves.toMatchObject({ status: 'pass' });
  });

  it('warns when data is most of a page of up to 100,000 characters', async () => {
    await expect(judge(prose(20) + table(100, 60_000))).resolves.toEqual({
      status: 'warn',
      message: expect.stringMatching(/^data makes up 7\d% of the \d+ characters of text; the largest is a table of 100 rows, 7\d%$/),
    });
  });

  it('fails when data is most of a page of more than 100,000 characters', async () => {
    await expect(judge(prose(40) + table(1000, 80_000))).resolves.toMatchObject({ status: 'fail' });
  });

  it.each([[49, 'pass'], [50, 'warn']])('takes a table of %i data rows to %s', async (rows, status) => {
    await expect(judge(table(rows, 60_000))).resolves.toMatchObject({ status });
  });

  it.each([[20, 'warn'], [21, 'pass']])('judges a table with %i rows of 100 that differ as %s', async (odd, status) => {
    const rows = `<tr><td>${'x '.repeat(300)}</td><td>1</td></tr>`.repeat(100 - odd)
      + Array.from({ length: odd }, () => `<tr><td>${'x '.repeat(300)}</td></tr>`).join('');
    await expect(judge(`<table>${rows}</table>`)).resolves.toMatchObject({ status });
  });

  it.each([
    ['in a pre', `<pre>${table(200, 60_000)}</pre>`],
    ['around a pre', table(200, 60_000).replace('<td>', '<td><pre>a</pre>')],
    ['of class highlight', table(200, 60_000, ' class="highlighttable"')],
    ['of class code', table(200, 60_000, ' class="code-listing"')],
    ['of class hljs', table(200, 60_000, ' class="hljs-ln"')],
  ])('takes no numbered code listing for data: one %s', async (_, html) => {
    await expect(judge(html)).resolves.toMatchObject({ status: 'pass' });
  });

  it('counts nested tables once', async () => {
    const inner = table(60, 30_000);
    const outer = `<table>${'<tr><td>y</td><td>1</td></tr>'.repeat(60)}<tr><td>${inner}</td><td>1</td></tr></table>`;
    await expect(judge(prose(40) + outer)).resolves.toMatchObject({ status: 'pass' });
  });

  it('counts a data table inside a table that lays out the page', async () => {
    await expect(judge(`<table><tr><td>${prose(10)}</td><td>${table(100, 60_000)}</td></tr></table>`))
      .resolves.toMatchObject({ status: 'warn' });
  });

  it('does not take the rows of a nested table for those of the table around it', async () => {
    const outer = `<table><tr><td><table>${'<tr><td>y</td></tr>'.repeat(60)}</table>${prose(60)}</td></tr></table>`;
    await expect(judge(outer)).resolves.toMatchObject({ status: 'pass' });
  });

  it.each([
    ['JSON that parses', json(60_000), 'a block of JSON'],
    ['a list that parses', JSON.stringify(Array.from({ length: 12_000 }, () => 1234)), 'a block of JSON'],
    ['JSON cut short, with many keys', `{\n${'"name": "value",\n'.repeat(4000)}`, 'a block of JSON'],
  ])('counts a pre of %s', async (_, text, name) => {
    await expect(judge(`<pre><code>${text}</code></pre>`)).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining(name),
    });
  });

  it.each([
    ['code that starts with a brace', `{ ${'call(); '.repeat(8000)}`],
    ['a long string, not an object', `"${'a b '.repeat(15_000)}"`],
    ['source code', 'const a = 1;\n'.repeat(5000)],
  ])('takes a pre of %s for no data', async (_, text) => {
    await expect(judge(`<pre>${text}</pre>`)).resolves.toMatchObject({ status: 'pass' });
  });

  it('counts JSON only in a pre of 2,000 characters or more', async () => {
    const small = `<pre>${json(1900)}</pre>`;
    await expect(judge(small.repeat(40))).resolves.toMatchObject({ status: 'pass' });
  });

  it('counts a run of encoded data, in a pre or not', async () => {
    await expect(judge(`<p>${base64(60_000)}</p>`)).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('a run of encoded data'),
    });
    await expect(judge(`<pre>${base64(120_000)}</pre>`)).resolves.toMatchObject({ status: 'fail' });
  });

  it.each([
    ['short runs', `${base64(1996)} `.repeat(40)],
    ['a run without a digit', 'aB'.repeat(30_000)],
    ['a run without an upper-case letter', 'a3'.repeat(30_000)],
    ['a run without a lower-case letter', 'B3'.repeat(30_000)],
  ])('takes %s for no data', async (_, text) => {
    await expect(judge(`<p>${text}</p>`)).resolves.toMatchObject({ status: 'pass' });
  });

  it('names the largest of several', async () => {
    await expect(judge(`<pre>${json(3000)}</pre>${table(100, 60_000)}<pre>${json(2000)}</pre>`)).resolves.toMatchObject({
      message: expect.stringContaining('the largest is a table of 100 rows'),
    });
  });

  it('reads a page without a body', async () => {
    await expect(judge(`<pre>${json(60_000)}</pre>`)).resolves.toMatchObject({ status: 'warn' });
    await expect(judgePage('bulk-data-kept-out', `<body><pre>${json(60_000)}</pre></body>`, {}, { url: SITE }))
      .resolves.toMatchObject({ status: 'warn' });
  });

  it('judges hostile pages quickly', async () => {
    const start = Date.now();
    await judge('<table><tr><td>'.repeat(30_000) + prose(60));
    await judge('<pre>'.repeat(30_000) + '{'.repeat(60_000));
    await judge(`<pre>{${'"'.repeat(200_000)}</pre>`);
    await judge(`<p>${`${'a'.repeat(1999)} `.repeat(500)}</p>`);
    expect(Date.now() - start).toBeLessThan(5000);
  });
});

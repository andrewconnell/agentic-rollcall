import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('heading-order', html);

const passed = { status: 'pass', message: 'one <h1>, and no heading level is skipped' };
const noH1 = { status: 'fail', message: 'the page has no <h1>' };

describe('heading-order', () => {
  it.each(['<h1>A</h1><h2>B</h2><h3>C</h3><h2>D</h2>', '<h2>Menu</h2><h1>A</h1>',
    '<h1>A</h1><template><h1>B</h1></template><noscript><h4>C</h4></noscript>'])('passes %s', async (html) => {
    await expect(run(html)).resolves.toEqual(passed);
  });

  it('warns about a second h1, naming it', async () => {
    await expect(run('<h1>A</h1><H1>Second <em>one</em></H1>')).resolves.toEqual({
      status: 'warn', message: 'the page has 2 <h1> elements, the second "Second one"',
    });
  });

  it('warns about a skipped level, naming the first', async () => {
    await expect(run('<h1>A</h1><div><h3>Deep</h3></div><h5>E</h5>')).resolves.toEqual({
      status: 'warn', message: 'an <h3> "Deep" follows an <h1>',
    });
  });

  it('names a heading by its own text, not what an unclosed one holds', async () => {
    await expect(run('<h1>A<h3>B<p>body text')).resolves.toEqual({
      status: 'warn', message: 'an <h3> "B" follows an <h1>',
    });
  });

  it.each([['Build<br>faster', 'Build faster'], ['<div>Title</div>', 'Title']])(
    'names <h1>%s</h1> "%s"', async (inner, name) => {
      await expect(run(`<h1>A</h1><h1>${inner}</h1>`)).resolves.toEqual({
        status: 'warn', message: `the page has 2 <h1> elements, the second "${name}"`,
      });
    });

  it.each(['', '<h2>B</h2>', '<template><h1>A</h1></template>'])('fails %s', async (html) => {
    await expect(run(html)).resolves.toEqual(noH1);
  });
});

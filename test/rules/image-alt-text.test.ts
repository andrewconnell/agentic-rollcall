import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('image-alt-text', html);

const passed = { status: 'pass', message: 'every image that needs alt has it' };

describe('image-alt-text', () => {
  it.each(['', '<img src="a" alt="A">', '<IMG SRC=a ALT>', '<img src="a" alt="">',
    '<img src="a" role="presentation">', '<img src="a" role="none">', '<img src="a" aria-hidden="true">',
    '<template><img src="a"></template>', '<noscript><img src="a"></noscript>'])('passes %s', async (html) => {
    await expect(run(html)).resolves.toEqual(passed);
  });

  it.each(['<div aria-hidden="true"><img src=a></div>', '<div hidden><p><img src=a></p></div>', '<img src=a hidden>'])(
    'does not judge an image that is hidden from everyone: %s', async (html) => {
      await expect(run(html)).resolves.toEqual(passed);
    });

  it.each(['<img src=a aria-label="Chart">', '<img src=a title="Chart">',
    '<p id="n">Chart</p><img src=a aria-labelledby="n">', '<p id="n" hidden>Chart</p><img src=a aria-labelledby="x n">',
  ])('takes another text alternative: %s', async (html) => {
    await expect(run(html)).resolves.toEqual(passed);
  });

  it.each(['<img src=a aria-label=" ">', '<img src=a title="">', '<img src=a aria-labelledby="gone">',
    '<p id="n"></p><img src=a aria-labelledby="n">',
    `<p id="n">Chart</p><img src=a aria-labelledby="${'x '.repeat(10)}n">`,
  ])('fails one that is empty: %s', async (html) => {
    await expect(run(html)).resolves.toEqual({
      status: 'fail', message: '1 <img> without alt, the first with src="a"',
    });
  });

  it('fails images without alt, giving the count and the first src', async () => {
    const html = '<img src="ok" alt=""><img src="/one.png" aria-hidden="false"><p><img src="/two.png" role="img">';
    await expect(run(html)).resolves.toEqual({
      status: 'fail', message: '2 <img> without alt, the first with src="/one.png"',
    });
  });

  it('names an image without a src, and cuts a long one short', async () => {
    await expect(run('<img>')).resolves.toEqual({ status: 'fail', message: '1 <img> without alt, the first with no src' });
    await expect(run(`<img src="${'a'.repeat(201)}">`)).resolves.toEqual({
      status: 'fail', message: `1 <img> without alt, the first with src="${'a'.repeat(200)}..."`,
    });
  });
});

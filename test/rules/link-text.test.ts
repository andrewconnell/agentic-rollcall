import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('link-text', html);

const passed = { status: 'pass', message: 'every link has text that says where it goes' };
const vague = (count: number, text: string, href: string) => ({
  status: 'warn', message: `${count} with vague text, the first "${text}" on href="${href}"`,
});
const empty = (count: number, href: string) => ({
  status: 'fail', message: `${count} with no text, the first with href="${href}"`,
});

describe('link-text', () => {
  it.each(['', '<a href="/a">Pricing</a>', '<a href="/a" aria-label="Pricing"></a>',
    '<a href="/a" title="Pricing"></a>', '<a href="/a"><img src="i" alt="Pricing"></a>',
    '<a href="/a"><svg aria-label="GitHub"></svg></a>', '<a href="/a"><svg><title>GitHub</title></svg></a>',
    '<a href="/a"><div><h3>Card</h3><p>Words</p></div></a>', '<a href="/a">Read more <span>about us</span></a>',
    '<a href="/a" aria-label="Read about pricing">more</a>', '<a name="top"></a>',
    '<a href="/a" aria-hidden="true"></a>', '<template><a href="/a"></a></template>',
    '<noscript><a href="/a"></a></noscript>'])('passes %s', async (html) => {
    await expect(run(html)).resolves.toEqual(passed);
  });

  it.each(['click here', 'Here', 'READ  MORE', 'more', ' link '])('warns about "%s"', async (text) => {
    await expect(run(`<a href="/a">${text}</a>`)).resolves.toEqual(
      vague(1, text.trim().replace(/\s+/g, ' '), '/a'));
  });

  it.each(['<a href="/a" aria-label="here">Pricing</a>', '<a href="/a" title="here"></a>',
    '<a href="/a"><img alt="here"></a>', '<a href="/a"><span>here</span><span aria-hidden="true">→</span></a>',
  ])('warns about %s', async (html) => {
    await expect(run(html)).resolves.toEqual(vague(1, 'here', '/a'));
  });

  it('counts the vague links', async () => {
    await expect(run('<a href="/a">here</a><a href="/b">more</a>')).resolves.toEqual(vague(2, 'here', '/a'));
  });

  it.each(['<a href="/a"></a>', '<a href="/a"> &nbsp; </a>', '<a href="/a" aria-label=" " title=""></a>',
    '<a href="/a"><img src="i" alt=""></a>', '<a href="/a"><img src="i"></a>', '<a href="/a"><svg></svg></a>',
    '<a href="/a"><img alt="logo" aria-hidden="true"></a>', '<a href="/a"><span aria-hidden="true">x</span></a>',
    '<a href="/a"><template>x</template></a>',
  ])('fails %s', async (html) => {
    await expect(run(html)).resolves.toEqual(empty(1, '/a'));
  });

  it('fails over warning, giving the count and the first href', async () => {
    await expect(run('<a href="/h">here</a><a href="/x"></a><a href=""></a>')).resolves.toEqual(empty(2, '/x'));
  });

  it('gives an unclosed link none of the text of the next one', async () => {
    await expect(run('<a href=/1></a><a href=/2><a href=/3>three</a>')).resolves.toEqual(empty(2, '/1'));
    await expect(run('<a href=/1>here<a href=/2>two</a>')).resolves.toEqual(vague(1, 'here', '/1'));
  });
});

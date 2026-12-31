import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('link-text', html);

const passed = { status: 'pass', message: 'every link has text that says where it goes' };
const vague = (count: number, text: string, href: string) => ({
  status: 'warn', message: `${count} link${count === 1 ? '' : 's'} with vague text, the first "${text}" on href="${href}"`,
});
const empty = (count: number, href: string) => ({
  status: 'fail', message: `${count} link${count === 1 ? '' : 's'} with no text, the first with href="${href}"`,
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

  it('reads the links of minified HTML', async () => {
    const html = '<nav><a href=/posts/>Posts</a><a class=x href=https://e.com/about/>About</a></nav>';
    await expect(run(html)).resolves.toEqual(passed);
    await expect(run('<a href=/posts/></a>')).resolves.toEqual(empty(1, '/posts/'));
  });

  it.each(['<div aria-hidden="true"><a href="/x"><img alt="" src=a></a></div>', '<div hidden><a href="/x"></a></div>',
    '<a href="/x" hidden></a>', '<div hidden><p><a href="/x">here</a></p></div>'])(
    'does not judge a link that is hidden from everyone: %s', async (html) => {
      await expect(run(html)).resolves.toEqual(passed);
    });

  it('takes no name from hidden content of a link, and one from a hidden element that it points at', async () => {
    await expect(run('<a href="/x"><b hidden>Pricing</b></a>')).resolves.toEqual(empty(1, '/x'));
    await expect(run('<div hidden><b id="n">Pricing</b></div><a href="/x" aria-labelledby="n"></a>')).resolves.toEqual(passed);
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

  it.each([
    '<span id="n">Pricing</span><a href="/a" aria-labelledby="n"></a>',
    '<a href="/a" aria-labelledby="gone n"></a><span id="n" aria-hidden="true">Pricing</span>',
    '<img id="n" src="i" alt="Pricing"><a href="/a" aria-labelledby="n"></a>',
    '<span id="n" aria-label="Pricing"></span><a href="/a" aria-labelledby="n">here</a>',
    '<a href="/a"><img src="i" aria-label="Home"></a>', '<a href="/a"><span aria-label="Home"></span></a>',
    '<a href="/a" aria-labelledby="gone">Pricing</a>',
    '<p id="n">Pricing</p><p id="n"></p><a href="/a" aria-labelledby="n"></a>',
  ])('takes the name of %s', async (html) => {
    await expect(run(html)).resolves.toEqual(passed);
  });

  it('puts aria-labelledby over aria-label, joining what its ids name', async () => {
    const html = '<p id="a">read</p><p id="b">more</p><a href="/a" aria-label="Pricing" aria-labelledby="a b"></a>';
    await expect(run(`${html}<a href="/b" aria-labelledby="b"></a>`)).resolves.toEqual(vague(2, 'read more', '/a'));
  });

  it.each(['<a href="/a" aria-labelledby="gone"></a>', '<span id="n"></span><a href="/a" aria-labelledby="n"></a>',
    '<template><span id="n">x</span></template><a href="/a" aria-labelledby="n"></a>',
    '<a href="/a"><span aria-label=" "></span></a>'])('fails %s', async (html) => {
    await expect(run(html)).resolves.toEqual(empty(1, '/a'));
  });

  it.each(['<div id="">Hello</div><a href="/a"></a>', '<a href="/a" id="">Pricing</a><a href="/a"></a>'])(
    'gives an empty id to no link: %s', async (html) => {
      await expect(run(html)).resolves.toEqual(empty(1, '/a'));
    });

  it('keeps the content of a link over an element with a bare id', async () => {
    await expect(run('<div id>read more</div><a href="/a">Pricing</a>')).resolves.toEqual(passed);
  });

  it('splits aria-labelledby on any white space, and reads at most 10 ids', async () => {
    const link = (ids: string) => `<p id="n">here</p><a href="/a" aria-labelledby="${ids}"></a>`;
    await expect(run(link('\n x\tn\n'))).resolves.toEqual(vague(1, 'here', '/a'));
    await expect(run(link('x '.repeat(9) + 'n'))).resolves.toEqual(vague(1, 'here', '/a'));
    await expect(run(link('x '.repeat(10) + 'n'))).resolves.toEqual(empty(1, '/a'));
  });

  it('takes no more time for each link that names a large element', async () => {
    const html = `<div id="n">${'word '.repeat(100_000)}</div>${'<a href=/a aria-labelledby=n></a>'.repeat(2000)}`;
    await expect(run(html)).resolves.toEqual(passed);
  });

  it('gives an unclosed link none of the text of the next one', async () => {
    await expect(run('<a href=/1></a><a href=/2><a href=/3>three</a>')).resolves.toEqual(empty(2, '/1'));
    await expect(run('<a href=/1>here<a href=/2>two</a>')).resolves.toEqual(vague(1, 'here', '/1'));
  });

  it('stays fast when the elements that name its controls are nested', async () => {
    const ids = Array.from({ length: 20_000 }, (_, index) => index);
    const html = ids.map((id) => `<div id="d${id}">`).join('') + '</div>'.repeat(ids.length)
      + ids.map((id) => `<a href="/" aria-labelledby="d${id}"></a>`).join('');
    await expect(run(html)).resolves.toMatchObject({ status: 'fail' });
  });
});

import { describe, expect, it } from 'vitest';
import { parseHtml, visibleText } from '../../src/own/check.ts';

describe('visibleText', () => {
  it('gives the text without what a reader does not see', () => {
    const root = parseHtml('<html><head><style>p { color: red }</style><SCRIPT>let a = "<b>";</SCRIPT></head>'
      + '<body><p>One &amp; <b>two</b></p><template><p>later</p></template><noscript>off</noscript>'
      + '<!-- note --> three</body></html>');
    expect(visibleText(root)).toBe('One & two three');
  });

  it.each([
    ['<p>a</p><p>b</p>', 'a b'],
    ['<ul><li>a</li><li>b</li></ul><table><tr><td>c</td><td>d</td></tr></table>', 'a b c d'],
    ['<H1>a</H1>b<br>c<div></div><div>d</div>', 'a b c d'],
    ['<p>a </p>\n<p> b</p>', 'a \n b'],
    ['<p>wor<b>d</b><span>s</span></p>', 'words'],
  ])('separates blocks, and only blocks: %s', (html, text) => {
    expect(visibleText(parseHtml(html))).toBe(text);
  });

  it('gives nothing for a root that is itself unseen', () => {
    expect(visibleText(parseHtml('<script>x</script>').querySelector('script')!)).toBe('');
  });

  it('keeps the order of a tree too deep to recurse over', () => {
    const root = parseHtml(`${'<div>'.repeat(50_000)}a<i>b</i>c`);
    expect(visibleText(root)).toBe('abc');
  });
});

describe('parseHtml', () => {
  it('reads many unclosed tags without stalling', () => {
    const started = Date.now();
    expect(visibleText(parseHtml(`${'<span></p>'.repeat(50_000)}end`))).toBe('end');
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('parses the content of pre, and not that of script', () => {
    const root = parseHtml('<pre><b>x</b></pre><script><b>y</b></script>');
    expect(root.querySelectorAll('b')).toHaveLength(1);
  });
});

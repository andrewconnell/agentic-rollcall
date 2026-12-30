import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { visibleText } from '../../src/own/check.ts';

describe('visibleText', () => {
  it('gives the text without what a reader does not see', () => {
    const root = parse('<html><head><style>p { color: red }</style><SCRIPT>let a = "<b>";</SCRIPT></head>'
      + '<body><p>One &amp; <b>two</b></p><template><p>later</p></template><noscript>off</noscript>'
      + '<!-- note --> three</body></html>');
    expect(visibleText(root)).toBe('One & two three');
  });

  it('gives nothing for a root that is itself unseen', () => {
    expect(visibleText(parse('<script>x</script>').querySelector('script')!)).toBe('');
  });

  it('keeps the order of a tree too deep to recurse over', () => {
    const root = parse(`${'<div>'.repeat(50_000)}a<i>b</i>c`);
    expect(visibleText(root)).toBe('abc');
  });
});

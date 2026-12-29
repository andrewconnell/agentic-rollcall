import { describe, expect, it } from 'vitest';
import { detailMarkdown } from '../../src/render/detail.ts';
import { MESSAGE_CAP } from '../../src/render/markdown.ts';

const LONG = 'x'.repeat(5000);

describe('detailMarkdown', () => {
  it('writes a note as one line', () => {
    expect(detailMarkdown([{ kind: 'note', text: 'No <level>\nyet.' }])).toBe('No &lt;level&gt; yet.');
  });

  it('writes a table under its heading', () => {
    expect(detailMarkdown([{
      kind: 'table', heading: 'Score of [all]', columns: ['Section', 'Score'],
      rows: [['a | b\nc', '1'], ['<d>', '–']],
    }])).toBe([
      '#### Score of \\[all\\]', '',
      '| Section | Score |', '| --- | --- |',
      '| a \\| b c | 1 |', '| &lt;d&gt; | – |',
    ].join('\n'));
  });

  it('drops a link that is not a web address and escapes the rest', () => {
    const links = [{ label: 'spec', url: 'javascript:alert(1)' }, { label: 'skill', url: 'https://a.test/s' }];
    expect(detailMarkdown([{ kind: 'table', heading: 'H', columns: ['A', 'B'], rows: [['x|y', links]] }]))
      .toContain('| x\\|y | [skill](https://a.test/s) |');
  });

  it('separates the links of a cell', () => {
    const links = [{ label: 'spec', url: 'https://a.test/1' }, { label: 'spec', url: 'https://a.test/2' }];
    expect(detailMarkdown([{ kind: 'table', heading: 'H', columns: ['A'], rows: [[links]] }]))
      .toContain('| [spec](https://a.test/1), [spec](https://a.test/2) |');
  });

  it('writes findings, and leaves out a resolution that is not there', () => {
    expect(detailMarkdown([{
      kind: 'findings', heading: 'Diagnostics', items: [
        { severity: 'warning', message: 'one\ntwo', resolution: 'x\ny' },
        { severity: '<b>', message: '[a](https://evil.test)', resolution: '' },
      ],
    }])).toBe([
      '#### Diagnostics', '',
      '- **warning:** one two', '  - What to do: x y',
      '- **&lt;b&gt;:** \\[a\\](https://evil.test)',
    ].join('\n'));
  });

  it('puts a blank line between blocks, and gives nothing for none', () => {
    const note = { kind: 'note', text: 'a' } as const;
    expect(detailMarkdown([note, note])).toBe('a\n\na');
    expect(detailMarkdown([])).toBe('');
  });

  it('cuts every long text', () => {
    const markdown = detailMarkdown([
      { kind: 'note', text: LONG },
      { kind: 'table', heading: LONG, columns: ['A'], rows: [[LONG]] },
      { kind: 'findings', heading: 'F', items: [{ severity: LONG, message: LONG, resolution: LONG }] },
    ]);
    expect(markdown.match(/x+…/g)).toEqual(Array(6).fill(`${'x'.repeat(MESSAGE_CAP)}…`));
  });
});

// Whether a heading in a tab still says which variant it belongs to when every
// panel is written out under the others.
import type { HTMLElement } from 'node-html-parser';
import { cut, elements, pageHtml, roleOf, tagOf, type Check } from '../own/check.ts';
import { textOf } from '../own/labels.ts';
import { panelGroups, type Panel } from '../own/panels.ts';

const PASSES = 0.25;           // share of the headings that may be generic
const FAILS = 0.5;

const isHeading = (element: HTMLElement): boolean => /^h[1-6]$/.test(tagOf(element)) || roleOf(element) === 'heading';

// a heading left open holds the next, whose text is not its own
const headingText = (heading: HTMLElement): string => textOf(heading, { ends: isHeading });

// the headings of a panel, in lower case; marks that are not seen, as in a heading's own anchor, are dropped
const headingsOf = ({ element }: Panel): string[] => elements(element, (each) => tagOf(each) === 'aside')
  .filter(isHeading)
  .map((heading) => cut(headingText(heading).replace(/\p{Cf}/gu, '').trim().toLowerCase()))
  .filter((text) => text !== '');

// a letter or digit of a script that puts spaces between words, and takes no endings onto a name
const LETTER = '(?![\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}\\p{Script=Thai}])[\\p{L}\\p{N}]';
const STARTS = new RegExp(`^${LETTER}`, 'u');
const ENDS = new RegExp(`${LETTER}$`, 'u');

/** True when `text` has `label` as a whole word, not as letters within one. */
function names(text: string, label: string): boolean {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const before = STARTS.test(label) ? `(?<!${LETTER})` : '';
  const after = ENDS.test(label) ? `(?!${LETTER})` : '';
  return new RegExp(before + escaped + after, 'u').test(text);
}

export const tabbedContentHeadings: Check = {
  rule: 'tabbed-content-headings',
  judges: 'page',
  async run(page) {
    let all = 0;
    let generic = 0;
    let judged = false;                              // a group has headings in two panels
    const repeated = new Map<string, number>();      // generic texts, by the panels that have them
    for (const group of panelGroups(pageHtml(page))) {
      if (group.kind !== 'tabs') continue;
      const panels = group.panels.map((panel) => ({ label: panel.label.toLowerCase(), headings: headingsOf(panel) }));
      judged ||= panels.filter(({ headings }) => headings.length > 0).length > 1;
      const inPanels = new Map<string, number>();
      for (const { headings } of panels) {
        for (const text of new Set(headings)) inPanels.set(text, (inPanels.get(text) ?? 0) + 1);
      }
      for (const { label, headings } of panels) {
        all += headings.length;
        for (const text of headings) {
          if (inPanels.get(text)! < 2 || (label !== '' && names(text, label))) continue;
          generic += 1;
          repeated.set(text, inPanels.get(text)!);
        }
      }
    }
    if (!judged) return { status: 'skip', message: 'no tabs with headings in two or more of their panels' };
    const found = `${generic} of ${all} headings in tabs are the same in several tabs and name none`;
    if (generic === 0) return { status: 'pass', message: found };
    const [text, panels] = [...repeated].reduce((one, other) => (other[1] > one[1] ? other : one));
    const share = generic / all;
    if (share <= PASSES) return { status: 'pass', message: found };
    const message = `${found}; "${text}" is in ${panels} panels`;
    return { status: share > FAILS && repeated.size > 1 ? 'fail' : 'warn', message };
  },
};

import {
  elements, isHidden, lengthOf, pageHtml, pageText, roleOf, runs, tagOf, type Check,
} from '../own/check.ts';
import { codeBlocks, docsPage } from '../own/developer.ts';

const EMPTY = 20;          // characters, as in server-rendered-content
const ENOUGH = 200;
const LONG = 2000;         // text that is hard to use without a heading
const LINE = 40;           // one shorter line of code is often a command, with nothing to highlight

const HEADING = /^h[1-6]$/;

export const docsPagesStructured: Check = {
  rule: 'docs-pages-structured',
  judges: 'page',
  async run(page) {
    const why = docsPage(page);
    if (why === null) return { status: 'skip', message: 'not developer documentation by two signs' };
    const root = pageHtml(page);
    const length = lengthOf(pageText(root, isHidden));
    const found = `developer documentation by ${why}; ${length} characters of text`;
    const scripted = elements(root).some(runs);
    if (scripted && length < EMPTY) return { status: 'fail', message: `${found}, which a script must add to` };
    const headed = elements(root, isHidden)
      .some((element) => HEADING.test(tagOf(element)) || roleOf(element) === 'heading');
    if (!headed && length >= LONG) return { status: 'fail', message: `${found} and no heading` };
    if (scripted && length < ENOUGH) return { status: 'warn', message: `${found}, fewer than ${ENOUGH}, and a script` };
    if (!headed) return { status: 'warn', message: `${found} and no heading` };
    const blocks = codeBlocks(root).filter(({ text, lines }) => lines > 1 || lengthOf(text) >= LINE);
    const named = blocks.filter((block) => block.named).length;
    const code = blocks.length === 0 ? 'no code block' : `${named} of ${blocks.length} code blocks name a language`;
    return { status: named * 2 >= blocks.length ? 'pass' : 'warn', message: `${found}, headings, ${code}` };
  },
};

import type { HTMLElement } from 'node-html-parser';
import { elements, oneLine, pageHtml, tagOf, visibleText, type Check } from '../own/check.ts';

const ENOUGH = 200;
const HEAD_ONLY = new Set(['title', 'script', 'style', 'meta', 'link', 'base']);
// the `type` of a script that a browser runs: none, `module` or a JavaScript MIME type. Any
// other is data, such as JSON-LD or an import map
const RUNS = /^(|module|(application|text)\/(x-)?(ecma|java)script|text\/(javascript1\.[0-5]|jscript|livescript))$/;

const runs = (element: HTMLElement): boolean =>
  tagOf(element) === 'script' && RUNS.test((element.getAttribute('type') ?? '').trim().toLowerCase());

export const serverRenderedContent: Check = {
  rule: 'server-rendered-content',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const body = elements(root).find((element) => tagOf(element) === 'body');
    // the body and </head> tags are optional: without a body, count all that only a head does not hold
    const text = body === undefined
      ? visibleText(root, { skips: (element) => HEAD_ONLY.has(tagOf(element)) })
        .replace(/<!doctype[^>]*>/i, '')
      : visibleText(body);
    const { length } = oneLine(text);
    const found = `the HTML has ${length} characters of text`;
    if (length >= ENOUGH) return { status: 'pass', message: found };
    // with no script to run, the little text there is was all sent by the server
    return elements(root).some(runs)
      ? { status: 'fail', message: `${found}, fewer than ${ENOUGH}` }
      : { status: 'pass', message: `${found}; the page is short and has no script` };
  },
};

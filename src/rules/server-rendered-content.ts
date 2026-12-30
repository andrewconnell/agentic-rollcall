import type { HTMLElement } from 'node-html-parser';
import { elements, oneLine, pageHtml, tagOf, visibleText, type Check } from '../own/check.ts';

const ENOUGH = 200;
const EMPTY = 20;          // fewer is a shell for a script to fill, or its "Loading…"
const HEAD_ONLY = new Set(['title', 'script', 'style', 'meta', 'link', 'base']);
// the `type` of a script that is code: none, `module` or a JavaScript MIME type, parameters
// aside. Any other is data, such as JSON-LD or an import map
const RUNS = /^(|module|(application|text)\/(x-)?(ecma|java)script|text\/(javascript1\.[0-5]|jscript|livescript))$/;

const runs = (element: HTMLElement): boolean =>
  tagOf(element) === 'script' && RUNS.test((element.getAttribute('type') ?? '').split(';')[0]!.trim().toLowerCase());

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
    const { length } = [...oneLine(text)];   // by code point
    const found = `the HTML has ${length} characters of text`;
    if (length >= ENOUGH) return { status: 'pass', message: found };
    // with no script to run, the little text there is was all sent by the server
    if (!elements(root).some(runs)) {
      return { status: 'pass', message: `${found}; the page is short and has no script` };
    }
    // a short page can be whole although it has a script, such as one for analytics
    return length < EMPTY
      ? { status: 'fail', message: `${found}, fewer than ${EMPTY}` }
      : { status: 'warn', message: `${found}, fewer than ${ENOUGH}` };
  },
};

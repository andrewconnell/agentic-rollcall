// Whether generated tables and data fill most of a page that is already too
// large to read.
import { TextNode, type HTMLElement } from 'node-html-parser';
import { elements, lengthOf, pageHtml, pageText, readJson, tagOf, visibleText, type Check } from '../own/check.ts';
import type { Fetched } from '../own/fetcher.ts';

const FITS = 50_000;           // characters of text
const TOO_MANY = 100_000;
const ROWS = 50;               // data rows that make a table data
const EVEN = 0.8;              // share of rows with the same number of cells
const BLOCK = 2_000;           // characters that make a block or a run data
const KEYS = 10;               // quoted keys that a cut JSON value needs, and one for each KEY_SPACE characters
const KEY_SPACE = 150;

// a table or a `pre`, with the one that it is in
interface Candidate {
  element: HTMLElement;
  outer: Candidate | undefined;
  cells: number[];             // of each data row of a table
  code: boolean;               // a table that lists code, or is in a `pre`
}

const CODE_CLASS = /highlight|code|hljs/i;
const UNREAD = new Set(['script', 'style', 'template', 'noscript']);

// every table and `pre` of a page, outer ones before the ones in them
function candidates(root: HTMLElement): Candidate[] {
  const found: Candidate[] = [];
  const left: Array<{ element: HTMLElement; outer?: Candidate; table?: Candidate; row?: { cells: number; data: boolean } }> =
    [{ element: root }];
  const rows: Array<{ table: Candidate; row: { cells: number; data: boolean } }> = [];
  for (let next = left.pop(); next !== undefined; next = left.pop()) {
    const { element } = next;
    let { outer, table, row } = next;
    const tag = tagOf(element);
    if (tag === 'table' || tag === 'pre') {
      const code = outer !== undefined && (tagOf(outer.element) === 'pre' || outer.code);
      const candidate: Candidate = {
        element, outer, cells: [], code: tag === 'table' && (code || CODE_CLASS.test(element.getAttribute('class') ?? '')),
      };
      // a table around a `pre` lays out code
      if (tag === 'pre' && table !== undefined) table.code = true;
      found.push(candidate);
      outer = candidate;
      table = tag === 'table' ? candidate : undefined;
      row = undefined;
    } else if (tag === 'tr' && table !== undefined) {
      row = { cells: 0, data: false };
      rows.push({ table, row });
    } else if ((tag === 'td' || tag === 'th') && row !== undefined) {
      row.cells += 1;
      row.data ||= tag === 'td';
    }
    for (let index = element.childNodes.length - 1; index >= 0; index -= 1) {
      const child = element.childNodes[index]!;
      if (child instanceof TextNode || UNREAD.has(tagOf(child as HTMLElement))) continue;
      left.push({ element: child as HTMLElement, outer, table, row });
    }
  }
  for (const { table, row } of rows) if (row.data) table.cells.push(row.cells);
  return found;
}

function isEvenTable({ cells, code }: Candidate): boolean {
  if (code || cells.length < ROWS) return false;
  const counts = new Map<number, number>();
  for (const count of cells) counts.set(count, (counts.get(count) ?? 0) + 1);
  return [...counts.values()].some((rows) => rows >= cells.length * EVEN);
}

// a JSON value, or what starts like one and has the keys of one, as a listing that was cut does
function isJson(text: string): boolean {
  if (!/^\s*[{[]/.test(text)) return false;
  if (readJson({ body: text } as Fetched) !== null) return true;
  const keys = text.match(/"[^"\\\n]*"[ \t]*:/g)?.length ?? 0;
  return keys >= KEYS && keys * KEY_SPACE >= text.length;
}

interface Data { name: string; length: number }

// the outermost tables and blocks of data, and their elements
function blocks(root: HTMLElement): { data: Data[]; counted: Set<HTMLElement> } {
  const data: Data[] = [];
  const counted = new Set<HTMLElement>();
  const covered = new Set<Candidate>();      // counted, in one that is counted, or a `pre` in one that was read
  for (const candidate of candidates(root)) {
    const { element, outer } = candidate;
    if (outer !== undefined && covered.has(outer)) {
      covered.add(candidate);
      continue;
    }
    if (tagOf(element) === 'table') {
      if (!isEvenTable(candidate)) continue;
      covered.add(candidate);
      counted.add(element);
      data.push({ name: `a table of ${candidate.cells.length} rows`, length: lengthOf(visibleText(element)) });
      continue;
    }
    // what is in a `pre` is its text: read it once
    covered.add(candidate);
    const text = visibleText(element);
    const length = lengthOf(text);
    if (length < BLOCK || !isJson(text)) continue;
    counted.add(element);
    data.push({ name: 'a block of JSON', length });
  }
  return { data, counted };
}

const isEncoded = (run: string): boolean => run.length >= BLOCK && /[A-Z]/.test(run) && /[a-z]/.test(run) && /\d/.test(run);

export const bulkDataKeptOut: Check = {
  rule: 'bulk-data-kept-out',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const all = lengthOf(pageText(root));
    const found = `the page holds ${all} characters of text`;
    if (all <= FITS) return { status: 'pass', message: found };
    const body = elements(root).find((element) => tagOf(element) === 'body') ?? root;
    const { data, counted } = blocks(body);
    for (const [run] of pageText(root, (element) => counted.has(element)).matchAll(/[A-Za-z0-9+/=]+/g)) {
      if (isEncoded(run)) data.push({ name: 'a run of encoded data', length: run.length });
    }
    const total = data.reduce((sum, each) => sum + each.length, 0);
    if (total <= all / 2) return { status: 'pass', message: `${found}, and data is not most of it` };
    const largest = data.reduce((one, other) => (other.length > one.length ? other : one));
    const share = (length: number): number => Math.round((length / all) * 100);
    return {
      status: all > TOO_MANY ? 'fail' : 'warn',
      message: `data makes up ${share(total)}% of the ${all} characters of text; the largest is ${largest.name}, ${share(largest.length)}%`,
    };
  },
};

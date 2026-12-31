// The reservation may stand in the file of the TDM Reservation Protocol, or on
// the home page as a response header or a <meta> element.
import { elements, homePage, notTextFile, readJson, tagOf, type Check } from '../own/check.ts';
import { readFile } from '../own/files.ts';
import { isObject } from '../adapters/shared.ts';
import type { Fetched } from '../own/fetcher.ts';

const NAME = 'tdm-reservation';

function entryFault(entry: unknown): string | null {
  if (!isObject(entry)) return 'is not an object';
  if (typeof entry.location !== 'string') return 'has no string location';
  const reservation = entry[NAME];
  if (reservation === 0 || reservation === 1) return null;
  return reservation === '0' || reservation === '1'
    ? `writes ${NAME} as a string, not a number` : `has no ${NAME} of 0 or 1`;
}

/** What the file declares, why it is no file to read, or what is wrong with it. */
function readDeclaration(file: Fetched): { locations: number } | { none: string } | { fault: string } {
  const why = notTextFile(file);
  if (why !== null) return { none: why };
  const json = readJson(file);
  if (json === null) return { none: 'is not JSON' };
  const entries = json.value;
  if (!Array.isArray(entries)) return { fault: 'is not a JSON array' };
  if (entries.length === 0) return { fault: 'is an empty array' };
  for (const [index, entry] of entries.entries()) {
    const fault = entryFault(entry);
    if (fault !== null) return { fault: `is not a valid declaration: entry ${index + 1} ${fault}` };
  }
  return { locations: entries.length };
}

const declared = (value: string | null | undefined): string | undefined =>
  ['0', '1'].find((each) => each === value?.trim());

export const tdmrep: Check = {
  rule: 'tdmrep',
  judges: 'site',
  async run(ctx) {
    const file = await readFile(ctx, '/.well-known/tdmrep.json');
    const found = readDeclaration(file);
    if ('locations' in found) {
      const plural = found.locations === 1 ? 'location' : 'locations';
      return { status: 'pass', message: `${file.url} declares ${found.locations} ${plural}` };
    }

    const { response, root } = await homePage(ctx);
    const header = declared(response.headers.get(NAME));
    const meta = header === undefined ? elements(root)
      .filter((element) => tagOf(element) === 'meta' && element.getAttribute('name')?.trim().toLowerCase() === NAME)
      .map((element) => declared(element.getAttribute('content')))
      .find((value) => value !== undefined) : undefined;
    const value = header ?? meta;
    if (value !== undefined) {
      const where = header === undefined ? 'a <meta> element' : 'a response header';
      return { status: 'pass', message: `the home page declares ${NAME} ${value} in ${where}` };
    }
    return 'fault' in found
      ? { status: 'warn', message: `${file.url} ${found.fault}` }
      : { status: 'fail', message: `no reservation: ${file.url} ${found.none}, and the home page declares none` };
  },
};

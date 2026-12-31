// The files that a site publishes for agents, read once for the run:
// ai-catalog.json and the discovery file of the Personal Agent Protocol.
import { isObject } from '../adapters/shared.ts';
import { homePage, jsonObjectOf, perRun, readGuess, readJsonObject, type SiteContext } from './check.ts';
import { relLinks } from './links.ts';
import { mayAsk } from './local.ts';

const CATALOG = '/.well-known/ai-catalog.json';
const POPPY = '/.well-known/poppy.json';
const ENTRIES = 200;       // read of a catalog

export interface CatalogEntry { type: string; url: string | null; data: Record<string, unknown> | null; fault: string | null }
export interface AiCatalog { url: string; finalUrl: string; wellKnown: boolean; entries: CatalogEntry[]; faults: string[] }

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

const listed = (lacks: string[]): string =>
  lacks.length < 2 ? lacks[0]! : `${lacks.slice(0, -1).join(', ')} and ${lacks.at(-1)!}`;

function entryOf(value: unknown, base: string): CatalogEntry {
  if (!isObject(value)) return { type: '', url: null, data: null, fault: 'is not an object' };
  const { identifier, type, mediaType, url, data } = value;
  const named = isText(type) ? type : isText(mediaType) ? mediaType : '';
  const address = isText(url) ? URL.parse(url, base)?.href ?? null : null;
  const inline = data !== undefined && data !== null;
  const lacks: string[] = [];
  if (!isText(identifier)) lacks.push('no identifier');
  if (named === '') lacks.push('no type');
  if (!isText(url) && !inline) lacks.push('neither url nor data');
  let fault = lacks.length > 0 ? `has ${listed(lacks)}` : null;
  if (isText(url) && inline) fault ??= 'has both url and data';
  if (isText(url) && address === null) fault ??= 'has a url that cannot be read';
  return { type: named, url: address, data: isObject(data) ? data : null, fault };
}

// the catalog at an address, or why it holds none. Throws as `readJsonObject` does
async function catalogAt(ctx: SiteContext, address: string, wellKnown: boolean): Promise<AiCatalog | { none: string }> {
  const file = wellKnown ? jsonObjectOf(await readGuess(ctx, address)) : await readJsonObject(ctx, address);
  if ('none' in file) return { none: `${address} ${file.none}` };
  const { entries, specVersion } = file.value;
  if (!Array.isArray(entries)) return { none: `${address} has no list of entries` };
  const { url, finalUrl } = file.response;
  return {
    url, finalUrl, wellKnown,
    entries: entries.slice(0, ENTRIES).map((entry: unknown) => entryOf(entry, finalUrl)),
    faults: isText(specVersion) ? [] : ['no specVersion'],
  };
}

// the address that the home page gives for the catalog; null for none
async function linkedCatalog(ctx: SiteContext): Promise<string | null> {
  try {
    return relLinks(await homePage(ctx)).find(({ rels }) => rels.includes('ai-catalog'))?.url ?? null;
  } catch {
    return null;       // the well-known file is all there is to go by
  }
}

export const aiCatalog = perRun(async (ctx): Promise<AiCatalog | { none: string }> => {
  const address = new URL(CATALOG, ctx.site).href;
  const known = await catalogAt(ctx, address, true);
  if (!('none' in known)) return known;
  const linked = await linkedCatalog(ctx);
  if (linked === null || linked === address) return known;
  if (mayAsk(ctx, linked) === null) return { none: `${known.none}; ${linked} is not asked` };
  const found = await catalogAt(ctx, linked, false);
  return 'none' in found ? { none: `${known.none}; ${found.none}` } : found;
});

export const poppy = perRun(async (ctx) => {
  const address = new URL(POPPY, ctx.site).href;
  const file = jsonObjectOf(await readGuess(ctx, address));
  if ('none' in file) return { none: `${address} ${file.none}` };
  const { value } = file;
  if (value.protocol_version === undefined && value.organization === undefined) {
    return { none: `${address} has neither protocol_version nor organization` };
  }
  return { url: file.url, finalUrl: file.response.finalUrl, value };
});

export interface PoppyApi { type: string; url: string }

/** The entries of `apis` that have a type and a url, whether it is a list or a mapping. */
export function poppyApis({ apis }: Record<string, unknown>): PoppyApi[] {
  const entries: unknown[] = Array.isArray(apis) ? apis : isObject(apis) ? Object.values(apis) : [];
  return entries.flatMap((entry) => (isObject(entry) && isText(entry.type) && isText(entry.url)
    ? [{ type: entry.type, url: entry.url }] : []));
}

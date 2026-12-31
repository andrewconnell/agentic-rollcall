// The config file of the own scanner: what to scan, for which kinds of
// site, and which rules to leave out. parseOwnConfig narrows the YAML by
// hand. Its errors name the key or the entry, and quote nothing of the
// file beyond a key, a rule id or a profile name that is short and plain. One
// of them that looks like a secret, and all that is under `addons`, is not quoted.
import { isIP } from 'node:net';
import { checkKeys, isText, quoted } from '../accept.ts';
import { isObject } from '../adapters/shared.ts';
import type { AddonChoices } from '../addons/addon.ts';
import { ADDONS } from '../addons/index.ts';
import { parseYaml } from '../files.ts';
import { ADDON_IDS, PROFILE_IDS, type Catalog, type Profile } from '../types.ts';
import { isDnsName } from './dns.ts';
import { compilePattern } from './patterns.ts';

export interface Exclusion { rule: string; reason: string }
export interface SitemapSource { url: string; include: string[]; exclude: string[]; sample: number | null }
export interface OwnOptions {
  site: string;                        // an origin, with a trailing slash
  profiles: Profile[] | 'all';
  dns: string[];
  pages: { list: string[]; sitemap: SitemapSource | null };   // absolute URLs on `site`
  exclude: Exclusion[];
  maxPages: number;
  local: boolean;                      // `site` is a private or local address
  addons: AddonChoices;                // {} when the file names none
}
// the file as written, checked; null is a key that the file leaves out
export interface RawOwnConfig {
  site: string | null;
  profiles: Profile[] | null;          // null also for `all`
  dns: string[] | null;
  pages: OwnOptions['pages'] | null;
  exclude: Exclusion[];
  maxPages: number | null;
  addons: AddonChoices;
}

const PROFILE_NAMES: readonly string[] = [...PROFILE_IDS, 'all'];

/** The named profiles in their fixed order, or 'all'. `refuse` words the error for a name that is none, and is at `at`. */
export function pickProfiles(names: string[], refuse: (name: string, at: number) => Error): Profile[] | 'all' {
  const at = names.findIndex((name) => !PROFILE_NAMES.includes(name));
  if (at !== -1) throw refuse(names[at]!, at);
  return names.includes('all') ? 'all' : PROFILE_IDS.filter((id) => names.includes(id));
}

// `shown` is the name with its quotes and a space before, or ''
export const unknownProfile = (shown: string): string =>
  `unknown profile${shown}, use ${PROFILE_NAMES.join(', ')}`;

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isText);
}

// One long word with a digit, or without anything that parts it into words.
const looksSecret = (value: unknown): boolean => typeof value === 'string'
  && /^[\w+/=.~-]{16,}$/.test(value) && (/\d/.test(value) || !/[_.-]/.test(value));

// As `quoted`, but '' for what may be a secret, which an error names by its place.
const shown = (value: string): string => (looksSecret(value) ? '' : quoted(value));

const byPlace = (where: string, at: number, known: string[]): Error =>
  new Error(`${where}: member ${at + 1} is not known; the known ones are: ${known.join(', ')}`);

// checkKeys, for a section of the file: a name that may be a secret is given by its place.
function checkNested(map: Record<string, unknown>, known: string[], where: string): void {
  const names = Object.keys(map);
  const at = names.findIndex((name) => !known.includes(name));
  if (looksSecret(names[at])) throw byPlace(where, at, known);
  checkKeys(map, known, where);
}

function mapping(value: unknown, known: string[], where: string): Record<string, unknown> {
  if (!isObject(value)) throw new Error(`${where} must be a mapping`);
  checkNested(value, known, where);
  return value;
}

function positiveInteger(value: unknown, where: string): number | null {
  if (value === undefined) return null;
  if (!Number.isInteger(value) || (value as number) < 1) throw new Error(`${where} must be a positive integer`);
  return value as number;
}

function parseSite(value: unknown, file: string): string | null {
  if (value === undefined) return null;
  const url = isText(value) ? URL.parse(value) : null;
  if (url !== null && (url.username !== '' || url.password !== '')) {
    throw new Error(`${file}: 'site' carries credentials, which a scan would publish; remove them`);
  }
  // an origin alone: its URL is the origin and the slash
  if (url === null || !['http:', 'https:'].includes(url.protocol) || url.href !== `${url.origin}/`) {
    throw new Error(`${file}: 'site' must be an http or https origin, such as https://example.com`);
  }
  return url.href;
}

// An entry of `pages`, absolute or relative to the site, as an absolute URL.
function onSite(entry: string, site: string, where: string): string {
  const url = URL.parse(entry, site);
  if (url !== null && (url.username !== '' || url.password !== '')) {
    throw new Error(`${where} carries credentials, which a scan would publish; remove them`);
  }
  if (url === null || `${url.origin}/` !== site) throw new Error(`${where} is not on the origin of 'site'`);
  return url.href;
}

// A sitemap may be hosted elsewhere, such as on a CDN. Only the pages it
// lists are held to the site.
function onWeb(entry: string, site: string, where: string): string {
  const url = URL.parse(entry, site);
  if (url !== null && (url.username !== '' || url.password !== '')) {
    throw new Error(`${where} carries credentials, which a scan would publish; remove them`);
  }
  if (url === null || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error(`${where} must be an http or https URL or a path`);
  }
  return url.href;
}

function parsePatterns(value: unknown, key: 'include' | 'exclude', file: string): string[] {
  const name = `'pages.sitemap.${key}'`;
  if (value === undefined) return [];
  if (!isTextList(value)) throw new Error(`${file}: ${name} must be a list of patterns`);
  for (const [index, pattern] of value.entries()) {
    try {
      compilePattern(pattern);
    } catch {
      throw new Error(`${file}: entry ${index + 1} of ${name} is not a valid regular expression`);
    }
  }
  return value;
}

function parseSitemap(value: unknown, site: string, file: string): SitemapSource | null {
  if (value === undefined) return null;
  const sitemap = mapping(value, ['url', 'include', 'exclude', 'sample'], `${file}: 'pages.sitemap'`);
  if (!isText(sitemap.url)) throw new Error(`${file}: 'pages.sitemap.url' must be a URL or a path`);
  return {
    url: onWeb(sitemap.url, site, `${file}: 'pages.sitemap.url'`),
    include: parsePatterns(sitemap.include, 'include', file),
    exclude: parsePatterns(sitemap.exclude, 'exclude', file),
    sample: positiveInteger(sitemap.sample, `${file}: 'pages.sitemap.sample'`),
  };
}

function parsePages(value: unknown, site: string | null, file: string): RawOwnConfig['pages'] {
  if (value === undefined) return null;
  const pages = mapping(value, ['list', 'sitemap'], `${file}: 'pages'`);
  if (site === null) throw new Error(`${file}: 'pages' needs 'site'`);
  const list = pages.list === undefined ? [] : pages.list;
  if (!isTextList(list)) throw new Error(`${file}: 'pages.list' must be a list of URLs or paths`);
  return {
    list: list.map((entry, index) => onSite(entry, site, `${file}: entry ${index + 1} of 'pages.list'`)),
    sitemap: parseSitemap(pages.sitemap, site, file),
  };
}

function parseProfiles(value: unknown, file: string): Profile[] | null {
  if (value === undefined) return null;
  if (!isTextList(value) || value.length === 0) throw new Error(`${file}: 'profiles' must be a list of profiles`);
  const picked = pickProfiles(value, (name, at) =>
    new Error(`${file}: ${looksSecret(name) ? `'profiles' entry ${at + 1}: ` : ''}${unknownProfile(shown(name))}`));
  return picked === 'all' ? null : picked;
}

// room for the labels that a check puts before it, in the 253 of a DNS name
const MAX_HOST = 230;

// An entry of `dns` as its host name, in ASCII.
function hostName(entry: string, where: string): string {
  // a URL parser drops some of these, and would let the entry pass
  const url = /[\s/\\?#@:]/.test(entry) ? null : URL.parse(`http://${entry}`);
  if (url === null || isIP(url.hostname) !== 0 || url.hostname.length > MAX_HOST || !isDnsName(url.hostname)) {
    throw new Error(`${where} must be a host name, such as example.com`);
  }
  return url.hostname;
}

function parseDns(value: unknown, file: string): string[] | null {
  if (value === undefined) return null;
  if (!isTextList(value) || value.length === 0) throw new Error(`${file}: 'dns' must be a list of host names`);
  return value.map((entry, index) => hostName(entry, `${file}: 'dns' entry ${index + 1}`));
}

function parseExclusions(value: unknown, catalog: Catalog, file: string): Exclusion[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${file}: 'exclude' must be a list of rules with reasons`);
  const seen = new Set<string>();
  return value.map((entry: unknown, index) => {
    const at = `${file}: 'exclude' entry ${index + 1}`;
    if (!isObject(entry)) throw new Error(`${at} is not a mapping`);
    checkNested(entry, ['rule', 'reason'], at);
    const { rule, reason } = entry;
    if (!isText(rule)) throw new Error(`${at}: 'rule' must be a rule id`);
    if (!catalog.rules.some(({ id }) => id === rule)) throw new Error(`${at}: unknown rule${shown(rule)}`);
    if (seen.has(rule)) throw new Error(`${at}: rule '${rule}' is listed twice`);
    seen.add(rule);
    if (!isText(reason)) throw new Error(`${at} (${rule}): 'reason' must be text that is not empty`);
    return { rule, reason };
  });
}

// Each add-on reads its own options. None takes a secret, so a key written
// here is an unknown key or a wrong value, which stops the run.
function parseAddons(value: unknown, file: string): AddonChoices {
  if (value === undefined) return {};
  if (!isObject(value)) throw new Error(`${file}: 'addons' must be a mapping`);
  // unlike other keys, its own text is not quoted: someone may have written a secret there
  if (Object.keys(value).some((name) => !(ADDON_IDS as readonly string[]).includes(name))) {
    throw new Error(`${file}: 'addons' has a member that is not known; the known ones are: ${ADDON_IDS.join(', ')}`);
  }
  return Object.fromEntries(ADDON_IDS.filter((id) => Object.hasOwn(value, id))
    .map((id) => [id, ADDONS[id].parseOptions(value[id], `${file}: 'addons.${id}'`)]));
}

const KEYS = ['site', 'profiles', 'dns', 'pages', 'exclude', 'max-pages', 'addons'];
// what someone writes for an add-on, and by a wrong indent writes here
const MISPLACED = new Map([['ahrefs', 'addons'], ['project', 'addons.ahrefs']]);
const SECRETS = ['key', 'token', 'api_key', 'apikey', 'secret', 'password'];

// As checkKeys, for the keys of the file itself. A member that may be a
// secret is named by its place, and no value is quoted.
function checkMembers(data: Record<string, unknown>, file: string): void {
  const members = Object.entries(data);
  const at = members.findIndex(([name]) => !KEYS.includes(name));
  if (at === -1) return;
  const [name, value] = members[at]!;
  const place = MISPLACED.get(name);
  if (place !== undefined) throw new Error(`${file}: '${name}' belongs under '${place}'`);
  if (SECRETS.includes(name.toLowerCase().replaceAll('-', '_'))) {
    throw new Error(`${file}: '${name}' is not a key of this file; a secret goes in the environment`);
  }
  if (looksSecret(name) || looksSecret(value)) {
    throw byPlace(file, at, KEYS);
  }
  throw new Error(`${file}: unknown key${quoted(name)}`);
}

/** Throws Error naming `path` and the key. Never echoes file content. */
export function parseOwnConfig(path: string, content: string, catalog: Catalog): RawOwnConfig {
  const file = `config: ${path}`;
  const data = parseYaml('config', path, content);
  if (!isObject(data)) throw new Error(`${file} is not a mapping`);
  checkMembers(data, file);
  const site = parseSite(data.site, file);
  return {
    site,
    profiles: parseProfiles(data.profiles, file),
    dns: parseDns(data.dns, file),
    pages: parsePages(data.pages, site, file),
    exclude: parseExclusions(data.exclude, catalog, file),
    maxPages: positiveInteger(data['max-pages'], `${file}: 'max-pages'`),
    addons: parseAddons(data.addons, file),
  };
}

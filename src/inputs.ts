// What a caller asks for, checked once for the action and the CLI.
import type { AgentDocsConfig } from 'afdocs';
import { BlockList, isIP } from 'node:net';
import { parseAcceptFile, type AcceptEntry } from './accept.ts';
import { isObject } from './adapters/shared.ts';
import { loadCatalog } from './catalog.ts';
import { sameUrl } from './consolidate.ts';
import { parseYaml, readText } from './files.ts';
import {
  parseOwnConfig, pickProfiles, unknownProfile, type OwnOptions, type RawOwnConfig,
} from './own/config.ts';
import { DEFAULT_SCANNERS, SCANNER_IDS, type Deps, type ScanInput, type ScannerId } from './types.ts';

export interface RawInputs {
  urls: string;
  scanners: string;
  failOn: string;
  outputDir: string;
  afdocsConfig: string;
  acceptFile: string;
  config: string;                 // the own scanner's file
  profile: string;
}

export interface Options {
  urls: string[];                 // never empty, the first is primary
  scanners: ScannerId[];
  failOn: 'none' | 'fail';
  outputDir: string;
  afdocsConfig: ScanInput['afdocsConfig'];
  acceptList: AcceptEntry[] | null;   // null when no file was given
  own: OwnOptions | null;             // null unless the own scanner runs
}

// not for the own scanner alone, which the page selection bounds
const MAX_URLS = 10;
const DEFAULT_MAX_PAGES = 200;
const LOCAL_NAME = /^localhost$|\.(localhost|local|internal)$/;

const LOCAL = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 32], ['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['169.254.0.0', 16],
] as const) {
  LOCAL.addSubnet(network, prefix);
  // the IPv4-compatible form, such as ::127.0.0.1; `::` is 0.0.0.0 in it
  LOCAL.addSubnet(`::${network}`, 96 + prefix, 'ipv6');
}
LOCAL.addAddress('::1', 'ipv6');
LOCAL.addSubnet('fc00::', 7, 'ipv6');
LOCAL.addSubnet('fe80::', 10, 'ipv6');

// A courtesy check on the host as the URL writes it: names are not
// resolved, so a public name that points at a private address gets by.
function isLocalHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  const family = isIP(host);
  if (family === 0) return LOCAL_NAME.test(host);
  return LOCAL.check(host, family === 4 ? 'ipv4' : 'ipv6');
}

function list(value: string, separator: RegExp): string[] {
  return value.split(separator).map((item) => item.trim()).filter((item) => item !== '');
}

function parseScanners(value: string): ScannerId[] {
  if (value.trim() === '') return [...DEFAULT_SCANNERS];
  const names = list(value, /,/);
  if (names.length === 0) throw new Error('scanners: name at least one');
  for (const name of names) {
    if (!SCANNER_IDS.includes(name as ScannerId)) {
      throw new Error(`scanners: unknown scanner '${name}', use ${SCANNER_IDS.join(', ')}`);
    }
  }
  return SCANNER_IDS.filter((id) => names.includes(id));
}

// `ownRun` holds every URL to one origin: `site`, or the first URL's.
function parseUrls(value: string, hosted: boolean, ownRun: boolean, site: string | null): string[] {
  const urls: string[] = [];
  const given = site !== null;
  let host = '';
  // With an '@' anywhere, any piece may be part of a password: one that
  // holds a comma is cut in two here. Errors then give the position only.
  const secretive = value.includes('@');
  for (const [index, entry] of list(value, /[\n,]/).entries()) {
    const name = secretive ? `entry ${index + 1}` : `'${entry}'`;
    const url = URL.parse(entry);
    // they would go to the hosted scanners and into the report
    if (url !== null && (url.username !== '' || url.password !== '')) {
      throw new Error(`urls: ${name} carries credentials, which a scan would publish; remove them`);
    }
    if (url === null || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
      throw new Error(`urls: ${name} is not an http or https URL`);
    }
    if (hosted && isLocalHost(url.hostname)) {
      throw new Error(
        `urls: ${name} is a private or local address, which the hosted scanners `
        + 'cannot reach; run it with scanners: afdocs or rollcall',
      );
    }
    if (site !== null && `${url.origin}/` !== site) {
      // an origin taken from the first URL may hold part of a password
      const on = secretive && !given ? 'the origin of the first' : site;
      throw new Error(`urls: ${name} is not on ${on}`);
    }
    if (ownRun) site ??= `${url.origin}/`;
    host ||= url.host;
    if (url.host !== host) {
      const first = secretive ? 'the host of the first' : host;
      throw new Error(`urls: all URLs must share one host, but ${name} is not on ${first}`);
    }
    if (!urls.some((seen) => sameUrl(seen, url.href))) urls.push(url.href);
  }
  return urls;
}

function isTextList(value: unknown): boolean {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isPage(value: unknown): boolean {
  if (typeof value === 'string') return true;
  return isObject(value) && typeof value.url === 'string'
    && (value.tag === undefined || typeof value.tag === 'string');
}

const CONFIG_KEYS: Array<[keyof AgentDocsConfig, (value: unknown) => boolean]> = [
  ['url', (value) => typeof value === 'string'],
  ['checks', isTextList],
  ['skipChecks', isTextList],
  ['options', isObject],
  ['pages', (value) => Array.isArray(value) && value.every(isPage)],
];

// Checks the shape only. Unknown check ids, an invalid `url` and the
// values under `options` are left to afdocs, which shows as unavailable
// when it rejects one.
function readAfdocsConfig(path: string, log: Deps['log']): Partial<AgentDocsConfig> {
  const config = parseYaml('afdocs-config', path, readText('afdocs-config', path));
  if (!isObject(config)) throw new Error(`afdocs-config: ${path} is not a mapping`);
  for (const [key, valid] of CONFIG_KEYS) {
    if (config[key] !== undefined && !valid(config[key])) {
      throw new Error(`afdocs-config: '${key}' in ${path} has the wrong shape`);
    }
  }
  const unknown = Object.keys(config).filter((key) => !CONFIG_KEYS.some(([known]) => known === key));
  if (unknown.length > 0) {
    const names = unknown.map((key) => `'${key}'`).join(', ');
    log(`afdocs-config: warning: ${path} has unknown keys, which are ignored: ${names}`);
  }
  return config;
}

function readAcceptFile(path: string): AcceptEntry[] {
  return parseAcceptFile(path, readText('accept-file', path), loadCatalog());
}

function readOwnConfig(path: string): RawOwnConfig {
  return parseOwnConfig(path, readText('config', path), loadCatalog());
}

function parseProfileInput(value: string): OwnOptions['profiles'] | null {
  if (value.trim() === '') return null;
  const names = list(value, /,/);
  if (names.length === 0) throw new Error('profile: name at least one');
  return pickProfiles(names, (name) => new Error(`profile: ${unknownProfile(` '${name}'`)}`));
}

// The URLs take the place of the file's pages, so that one file serves a
// whole site and the pages that a change touched.
function ownOptions(
  urls: string[], file: RawOwnConfig | null, profiles: OwnOptions['profiles'] | null,
): OwnOptions {
  const site = file?.site ?? `${new URL(urls[0]!).origin}/`;
  const { hostname } = new URL(site);
  return {
    site,
    profiles: profiles ?? file?.profiles ?? 'all',
    dns: file?.dns ?? [hostname],
    pages: urls.length > 0 ? { list: urls, sitemap: null } : file?.pages ?? { list: [], sitemap: null },
    exclude: file?.exclude ?? [],
    maxPages: file?.maxPages ?? DEFAULT_MAX_PAGES,
    local: isLocalHost(hostname),
  };
}

// An empty value means the default, the same one action.yml declares.
// Throws on anything wrong, so that a caller's mistake stops the run
// before any URL is sent; only a scanner's own failure is reported.
export function parseInputs(raw: RawInputs, log: Deps['log']): Options {
  const scanners = parseScanners(raw.scanners);
  const failOn = raw.failOn.trim() || 'none';
  if (failOn !== 'none' && failOn !== 'fail') {
    throw new Error(`fail-on must be none or fail, not '${failOn}'`);
  }
  const ownRun = scanners.includes('rollcall');
  const ownPath = raw.config.trim();
  if (ownPath !== '' && !ownRun) throw new Error('config: needs scanners to include rollcall');
  if (raw.profile.trim() !== '' && !ownRun) throw new Error('profile: needs scanners to include rollcall');
  const ownFile = ownPath === '' ? null : readOwnConfig(ownPath);
  const profiles = parseProfileInput(raw.profile);
  const hosted = scanners.some((id) => id !== 'afdocs' && id !== 'rollcall');
  const urls = parseUrls(raw.urls, hosted, ownRun, ownFile?.site ?? null);
  // alone, the own scanner can take its site and its pages from the file
  const alone = ownRun && scanners.length === 1;
  if (urls.length === 0 && !(alone && ownFile?.site)) throw new Error('urls: give at least one URL');
  if (!alone && urls.length > MAX_URLS) throw new Error(`urls: at most ${MAX_URLS}, not ${urls.length}`);
  const own = ownRun ? ownOptions(urls, ownFile, profiles) : null;
  const configPath = raw.afdocsConfig.trim();
  const acceptPath = raw.acceptFile.trim();
  return {
    urls: urls.length > 0 ? urls : [own!.site],
    scanners,
    failOn,
    outputDir: raw.outputDir.trim() || 'agentic-rollcall',
    afdocsConfig: configPath === '' ? null : readAfdocsConfig(configPath, log),
    acceptList: acceptPath === '' ? null : readAcceptFile(acceptPath),
    own,
  };
}

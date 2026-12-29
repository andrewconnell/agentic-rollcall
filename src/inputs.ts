// What a caller asks for, checked once for the action and the CLI.
import type { AgentDocsConfig } from 'afdocs';
import { readFileSync } from 'node:fs';
import { BlockList, isIP } from 'node:net';
import { parse, YAMLParseError } from 'yaml';
import { isObject } from './adapters/shared.ts';
import { sameUrl } from './consolidate.ts';
import { SCANNER_IDS, type Deps, type ScanInput, type ScannerId } from './types.ts';

export interface RawInputs {
  urls: string;
  scanners: string;
  failOn: string;
  outputDir: string;
  afdocsConfig: string;
}

export interface Options {
  urls: string[];                 // never empty, the first is primary
  scanners: ScannerId[];
  failOn: 'none' | 'fail';
  outputDir: string;
  afdocsConfig: ScanInput['afdocsConfig'];
}

const MAX_URLS = 10;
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
  if (value.trim() === '') return [...SCANNER_IDS];
  const names = list(value, /,/);
  if (names.length === 0) throw new Error('scanners: name at least one');
  for (const name of names) {
    if (!SCANNER_IDS.includes(name as ScannerId)) {
      throw new Error(`scanners: unknown scanner '${name}', use ${SCANNER_IDS.join(', ')}`);
    }
  }
  return SCANNER_IDS.filter((id) => names.includes(id));
}

function parseUrls(value: string, hosted: boolean): string[] {
  const urls: string[] = [];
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
        + 'cannot reach; run it with scanners: afdocs',
      );
    }
    host ||= url.host;
    if (url.host !== host) {
      const first = secretive ? 'the host of the first' : host;
      throw new Error(`urls: all URLs must share one host, but ${name} is not on ${first}`);
    }
    if (!urls.some((seen) => sameUrl(seen, url.href))) urls.push(url.href);
  }
  if (urls.length === 0) throw new Error('urls: give at least one URL');
  if (urls.length > MAX_URLS) throw new Error(`urls: at most ${MAX_URLS}, not ${urls.length}`);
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

function readText(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    throw new Error(`afdocs-config: cannot read ${path}: ${code === 'ENOENT' ? 'no such file' : code}`);
  }
}

// The parser's messages and warnings quote the file, which may be the
// wrong one and hold a secret, so an error gives the position only.
function parseYaml(path: string, content: string): unknown {
  try {
    return parse(content, { logLevel: 'error' });
  } catch (error) {
    const [at] = (error instanceof YAMLParseError && error.linePos) || [];
    const where = at === undefined ? '' : ` (line ${at.line}, column ${at.col})`;
    throw new Error(`afdocs-config: ${path} is not valid YAML${where}`);
  }
}

// Checks the shape only. Unknown check ids, an invalid `url` and the
// values under `options` are left to afdocs, which shows as unavailable
// when it rejects one.
function readAfdocsConfig(path: string, log: Deps['log']): Partial<AgentDocsConfig> {
  const config = parseYaml(path, readText(path));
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

// An empty value means the default, the same one action.yml declares.
// Throws on anything wrong, so that a caller's mistake stops the run
// before any URL is sent; only a scanner's own failure is reported.
export function parseInputs(raw: RawInputs, log: Deps['log']): Options {
  const scanners = parseScanners(raw.scanners);
  const failOn = raw.failOn.trim() || 'none';
  if (failOn !== 'none' && failOn !== 'fail') {
    throw new Error(`fail-on must be none or fail, not '${failOn}'`);
  }
  const urls = parseUrls(raw.urls, scanners.some((id) => id !== 'afdocs'));
  const configPath = raw.afdocsConfig.trim();
  return {
    urls,
    scanners,
    failOn,
    outputDir: raw.outputDir.trim() || 'agentic-rollcall',
    afdocsConfig: configPath === '' ? null : readAfdocsConfig(configPath, log),
  };
}

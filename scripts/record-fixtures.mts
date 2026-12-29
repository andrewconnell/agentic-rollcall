// Re-records the test fixtures from the live scanners:
//   node scripts/record-fixtures.mts <scanner> <url> <out.json>
// afdocs runs here, not on a server: it reads its pages from
// test/fixtures/afdocs/config.yml, whose `url` wins over <url>.
// afdocs-defaults reads <url> with no config, so no page has a tag; its
// fixture, untagged.json, is recorded from scripts/serve-fixture-site.mts.
// The response is saved pretty-printed. The repo is public, so page body
// previews, request ids, cookies and UUIDs are replaced on the way, and
// every result is cut down to the fields in KEPT. The names a site gives
// its MCP server or agent in a discovery card become a placeholder.
// Still check the file for tokens, cookies, IP addresses and e-mail
// addresses before committing it.
import { computeScore, runChecks } from 'afdocs';
import { createClient, type Result } from 'isagentready/sdk';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';

type Recorder = (url: string) => Promise<unknown>;

async function recordIsitagentready(url: string): Promise<unknown> {
  const response = await fetch('https://isitagentready.com/api/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'agentic-rollcall' },
    body: JSON.stringify({ url }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function unwrap<T>(result: Result<T>): T {
  if (result.ok) return result.data;
  const { message, status, retryAfter } = result.error;
  throw new Error(`${message} (status ${status}, retry after ${retryAfter})`);
}

// One scan of the site: the SDK starts it and waits as the server asks.
async function recordIsagentready(url: string): Promise<unknown> {
  const client = createClient();
  const { domain, retry_after } = unwrap(await client.startScan(url));
  return unwrap(
    await client.pollUntilComplete(domain, undefined, { firstWaitSeconds: retry_after }),
  );
}

const AFDOCS_CONFIG = resolve(import.meta.dirname, '../test/fixtures/afdocs/config.yml');

// One run from this machine, at the afdocs default concurrency and delay.
async function recordAfdocs(url: string): Promise<unknown> {
  const config = parse(readFileSync(AFDOCS_CONFIG, 'utf8')) as {
    url?: string;
    pages: Array<{ url: string; tag: string }>;
  };
  const report = await runChecks(config.url ?? url, {
    curatedPages: config.pages,
    samplingStrategy: 'curated',
  });
  return { report, score: computeScore(report) };
}

async function recordAfdocsDefaults(url: string): Promise<unknown> {
  const report = await runChecks(url);
  return { report, score: computeScore(report) };
}

const RECORDERS = new Map<string, Recorder>([
  ['afdocs', recordAfdocs],
  ['afdocs-defaults', recordAfdocsDefaults],
  ['isitagentready', recordIsitagentready],
  ['isagentready', recordIsagentready],
]);

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const REDACTED_KEYS = new Set(['bodypreview', 'cf-ray', 'set-cookie']);
// a header quoted inside a longer text
const SET_COOKIE = /(set-cookie:[ \t]*)[^\r\n]+/gi;

// `true` keeps a value, 'flag' only whether there is one, and 'prose' puts
// a placeholder in its place; an object keeps the named keys of an object,
// or of each object in a list. The key '*' stands for every other key.
interface Kept {
  [key: string]: true | 'flag' | 'prose' | Kept;
}

const PROSE = '(requirement text removed from fixture)';

// An isitagentready result tells how to meet each requirement of the next
// level in text that belongs to a closed service. The placeholder keeps
// the shape for the adapter to render.
const ISITAGENTREADY_KEPT: Kept = {
  url: true,
  targetUrl: true,
  scannedAt: true,
  level: true,
  levelName: true,
  checks: { '*': { '*': { status: true, message: true } } },
  nextLevel: {
    target: true,
    name: true,
    requirements: {
      check: true,
      description: 'prose',
      shortPrompt: 'prose',
      prompt: 'prose',
      specUrls: true,
      skillUrl: true,
    },
  },
};

// An isagentready result explains each check in prose that this repo must
// not hold a copy of. Only what the adapter reads, and what identifies a
// result, is kept, so a field the API adds later is dropped by default.
const ISAGENTREADY_KEPT: Kept = {
  id: true,
  domain: true,
  status: true,
  overall_score: true,
  letter_grade: true,
  methodology_version: true,
  categories: {
    category: true,
    label: true,
    score: true,
    max_score: true,
    checkpoints: {
      id: true,
      checkpoint_id: true,
      name: true,
      status: true,
      score: true,
      max_score: true,
      applicable: true,
      detail_url: true,
      details: true,
    },
  },
  training_exposure: {
    checks: { id: true, checkpoint_id: true, status: true },
  },
};

// The `details` of an afdocs check quote the pages it read. Only the
// address of each page and the fields that hold its status are kept.
const AFDOCS_PAGE: Kept = {
  url: true,
  status: true,
  classification: true,
  supported: true,
  skipped: true,
  found: true,
  positionPercent: true,
  hasGenericMajority: true,
  hasCrossGroupGeneric: true,
  error: 'flag',
};

const AFDOCS_KEPT: Kept = {
  report: {
    url: true,
    timestamp: true,
    specUrl: true,
    afdocsVersion: true,
    specVersion: true,
    results: {
      id: true,
      category: true,
      status: true,
      message: true,
      dependsOn: true,
      details: {
        pageResults: AFDOCS_PAGE,
        tabbedPages: AFDOCS_PAGE,
        analyses: AFDOCS_PAGE,
        endpointResults: AFDOCS_PAGE,
      },
    },
    summary: true,
    checkDefinitions: { '*': { description: true, specUrl: true } },
    categories: { '*': { name: true, order: true } },
    urlTags: true,
    testedPages: true,
    samplingStrategy: true,
    requestSummary: true,
  },
  score: {
    scoringVersion: true,
    overall: true,
    grade: true,
    cap: true,
    categoryScores: true,
    tagScores: {
      '*': {
        score: true,
        grade: true,
        pageCount: true,
        checks: {
          checkId: true,
          category: true,
          weight: true,
          proportion: true,
          pages: { url: true, status: true },
        },
      },
    },
    diagnostics: { id: true, severity: true, message: true, resolution: true },
    resolutions: true,
  },
};

const KEPT = new Map<string, Kept>([
  ['afdocs', AFDOCS_KEPT],
  ['afdocs-defaults', AFDOCS_KEPT],
  ['isagentready', ISAGENTREADY_KEPT],
  ['isitagentready', ISITAGENTREADY_KEPT],
]);

function keep(value: unknown, kept: Kept): unknown {
  if (Array.isArray(value)) return value.map((item: unknown) => keep(item, kept));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) => {
      const rule = Object.hasOwn(kept, key) ? kept[key] : kept['*'];
      if (rule === undefined) return [];
      if (rule === 'flag') return [[key, Boolean(child)]];
      if (rule === 'prose') return [[key, PROSE]];
      return [[key, rule === true ? child : keep(child, rule)]];
    }),
  );
}

// A scanner may echo the scanned site's server or agent card. What the
// card calls itself is the site's, so a placeholder stands in for it.
const CARD = /(?:server|agent)[-_]?(?:card|info)$/i;
const CARD_NAMES = new Set(['name', 'title', 'id', 'displayname']);
const SERVER = 'example-server';
// the fields that hold a scanner's free text
const FREE_TEXT = new Set(['message', 'details']);

// Every text under one of CARD_NAMES, at any depth inside a card.
function cardNames(value: unknown, inCard = false): string[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, child]: [string, unknown]) =>
    (inCard && typeof child === 'string' && child.trim() !== '' && CARD_NAMES.has(key.toLowerCase())
      ? [child]
      : cardNames(child, inCard || CARD.test(key))));
}

// Replaces those names under their keys, and as whole words in the free
// text of the same response, where a scanner may quote them.
function maskCards(response: unknown): unknown {
  const names = [...new Set(cardNames(response))]
    .sort((a, b) => b.length - a.length)      // a name may start with another
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (names.length === 0) return response;
  const quoted = new RegExp(`(?<![\\w-])(?:${names.join('|')})(?![\\w-])`, 'g');
  const mask = (value: unknown, inCard: boolean): unknown => {
    if (Array.isArray(value)) return value.map((item: unknown) => mask(item, inCard));
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(Object.entries(value).map(([key, child]: [string, unknown]) => {
      if (typeof child !== 'string') return [key, mask(child, inCard || CARD.test(key))];
      if (inCard && CARD_NAMES.has(key.toLowerCase())) return [key, SERVER];
      return [key, FREE_TEXT.has(key) ? child.replace(quoted, SERVER) : child];
    }));
  };
  return mask(response, false);
}

// No adapter reads the redacted values, so the fixtures keep the shape only.
export function toFixture(scanner: string, response: unknown): string {
  const kept = KEPT.get(scanner);
  // never save a whole answer: it may hold text that is not ours to copy
  if (kept === undefined) throw new Error(`no list of fields to keep for '${scanner}'`);
  const json = JSON.stringify(
    keep(maskCards(response), kept),
    (key, value: unknown) => {
      if (REDACTED_KEYS.has(key.toLowerCase())) return '(removed)';
      return typeof value === 'string' ? value.replace(SET_COOKIE, '$1(removed)') : value;
    },
    2,
  );
  return `${json.replace(UUID, '00000000-0000-0000-0000-000000000000')}\n`;
}

async function main(): Promise<void> {
  const [scanner = '', url, out] = process.argv.slice(2);
  const record = RECORDERS.get(scanner);
  if (record === undefined || url === undefined || out === undefined) {
    const scanners = [...RECORDERS.keys()].join(', ');
    throw new Error(`usage: record-fixtures.mts <${scanners}> <url> <out.json>`);
  }
  writeFileSync(out, toFixture(scanner, await record(url)));
}

if (import.meta.main) await main();

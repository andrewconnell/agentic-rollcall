// isagentready.com scans a whole site, so only the primary URL is sent:
// its SDK starts the scan and polls until it ends. The SDK checks the
// envelope of a result only, so the rest is narrowed here before use.
import { createClient, type SdkError } from 'isagentready/sdk';
import type {
  Adapter, CheckResult, Deps, DetailBlock, EarlierScan, Headline, ScannerRun, ScanInput, Status,
} from '../types.ts';
import { isObject, minute, points, text } from './shared.ts';

const HOST = 'isagentready.com';

const STATUSES = new Map<unknown, Status>([
  ['pass', 'pass'], ['partial', 'warn'], ['fail', 'fail'], ['skip', 'skip'],
]);

// The checkpoint's public page, when the scanner names one on its own site.
function link(detailUrl: unknown): string | null {
  const url = URL.parse(text(detailUrl));
  return url?.protocol === 'https:' && url.host === HOST ? url.href : null;
}

function toCheck(checkpoint: unknown): CheckResult | null {
  if (!isObject(checkpoint)) return null;
  // `id` holds a legacy number when `checkpoint_id` is present
  const checkId = text(checkpoint.checkpoint_id) || text(checkpoint.id);
  if (checkId === '') return null;
  return {
    scanner: 'isagentready',
    checkId,
    status: checkpoint.applicable === false ? 'skip' : (STATUSES.get(checkpoint.status) ?? 'error'),
    message: text(checkpoint.details),
    link: link(checkpoint.detail_url),
    pages: [],
  };
}

// The training exposure checks sit outside the categories and carry no
// verdict, only what the scanner found.
function toExposureCheck(entry: unknown): CheckResult | null {
  if (!isObject(entry)) return null;
  const checkId = text(entry.checkpoint_id) || text(entry.id);
  if (checkId === '') return null;
  return {
    scanner: 'isagentready',
    checkId,
    status: 'skip',
    message: `exposure status: ${text(entry.status) || 'not given'}`,
    link: null,
    pages: [],
  };
}

function exposureChecks(exposure: unknown): CheckResult[] | null {
  if (exposure === undefined || exposure === null) return [];
  if (!isObject(exposure)) return null;
  if (exposure.checks === undefined) return [];
  if (!Array.isArray(exposure.checks)) return null;
  const checks = (exposure.checks as unknown[]).map(toExposureCheck);
  return checks.every((check) => check !== null) ? checks : null;
}

// null when any part is unreadable: a check is never silently dropped
function categoryChecks(categories: unknown): CheckResult[] | null {
  if (!Array.isArray(categories)) return null;
  const checks: CheckResult[] = [];
  for (const category of categories as unknown[]) {
    if (!isObject(category) || !Array.isArray(category.checkpoints)) return null;
    for (const checkpoint of category.checkpoints as unknown[]) {
      const check = toCheck(checkpoint);
      if (check === null) return null;
      checks.push(check);
    }
  }
  return checks;
}

function headline(score: unknown, grade: unknown): Headline | null {
  if (typeof score !== 'number' || typeof grade !== 'string') return null;
  return { kind: 'score', score, grade };
}

function describeError({ status, retryAfter, message }: SdkError): string {
  if (status !== 429) return message;
  return retryAfter === null ? 'rate limited' : `rate limited, retry after ${retryAfter} seconds`;
}

function unavailable(reason: string, deps: Deps): ScannerRun {
  deps.log(`isagentready: scan failed: ${reason}`);
  return { scanner: 'isagentready', available: false, reason };
}

function earlier(scannedAt: unknown, deps: Deps): EarlierScan {
  const time = new Date(text(scannedAt));
  const at = Number.isNaN(time.getTime()) ? null : time.toISOString();
  deps.log(`isagentready: no new scan; the result is from ${at === null ? 'an unknown time' : minute(at)}`);
  return { at };
}

async function run(input: ScanInput, deps: Deps): Promise<ScannerRun> {
  const client = createClient({ fetch: deps.fetch });
  const started = await client.startScan(input.urls[0]!);
  if (!started.ok) return unavailable(describeError(started.error), deps);

  // The server keeps a result for an hour. Asked for a scan in that time, it
  // answers with that result, already completed, and starts nothing.
  const cached = started.data.status === 'completed';

  // a failed or canceled scan comes back as an error naming which
  const done = await client.pollUntilComplete(started.data.domain, undefined, {
    firstWaitSeconds: started.data.retry_after,
    sleep: deps.sleep,
  });
  if (!done.ok) return unavailable(describeError(done.error), deps);

  const scored = categoryChecks(done.data.categories);
  const exposure = exposureChecks(done.data.training_exposure);
  if (scored === null || exposure === null) {
    return unavailable('unexpected response: no readable checkpoints', deps);
  }
  // in the response, but not in the SDK's type
  const { scanned_at: scannedAt } = done.data as typeof done.data & { scanned_at?: unknown };
  return {
    scanner: 'isagentready',
    available: true,
    scope: 'site',
    headline: headline(done.data.overall_score, done.data.letter_grade),
    ...(cached && { earlierScan: earlier(scannedAt, deps) }),
    checks: [...scored, ...exposure],
    raw: done.data,
  };
}

function detail(raw: unknown): DetailBlock[] {
  const categories = isObject(raw) ? raw.categories : undefined;
  if (!Array.isArray(categories)) return [];
  const rows = categories
    .filter(isObject)
    .map((item) => [text(item.label), `${points(item.score)}/${points(item.max_score)}`]);
  if (rows.length === 0) return [];
  return [{ kind: 'table', heading: 'Score by category', columns: ['Category', 'Score'], rows }];
}

export const isagentready: Adapter = {
  id: 'isagentready',
  sendsUrlsTo: HOST,
  run,
  detail,
};

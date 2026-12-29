// isitagentready.com judges one URL per request, so this scans the URLs
// one at a time and merges the answers by check. The endpoint is not a
// documented contract: everything it returns is narrowed before use.
import type {
  Adapter, CheckResult, Deps, DetailBlock, DetailLink, Headline, PageStatus, ScannerRun, ScanInput,
  Status, UnansweredUrl,
} from '../types.ts';
import { isObject, isProblem, RANK, text } from './shared.ts';

const ENDPOINT = 'https://isitagentready.com/api/scan';
const TIMEOUT_MS = 60_000;
const PAUSE_MS = 2000;

// No URL is sent after this, so that the last request can still time out
// before the deadline in run.ts, which discards the answers so far.
const BUDGET_MS = 8 * 60_000;

const STATUSES = new Map<unknown, Status>([['pass', 'pass'], ['fail', 'fail'], ['neutral', 'skip']]);

interface Response {
  level?: unknown;
  levelName?: unknown;
  nextLevel?: unknown;
  checks: Record<string, Record<string, unknown>>;
}

function isResponse(value: unknown): value is Response {
  return isObject(value) && isObject(value.checks) && Object.values(value.checks).every(isObject);
}

async function scanUrl(url: string, deps: Deps): Promise<Response> {
  const answer = await deps.fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
  const body = await answer.text();
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error('invalid JSON in the response');
  }
  if (!isResponse(data)) throw new Error('unexpected response: no readable checks');
  return data;
}

function headline(response: Response | undefined): Headline | null {
  const { level, levelName } = response ?? {};
  if (typeof level !== 'number' || typeof levelName !== 'string') return null;
  return { kind: 'level', level, name: levelName };
}

function mergeChecks(responses: Map<string, Response>): CheckResult[] {
  const results = new Map<string, CheckResult>();
  for (const [url, response] of responses) {
    for (const group of Object.values(response.checks)) {
      for (const [checkId, value] of Object.entries(group)) {
        const check = isObject(value) ? value : {};
        const page: PageStatus = { url, status: STATUSES.get(check.status) ?? 'error' };
        const message = text(check.message);
        const messages = isProblem(page.status) ? [message] : [];
        const result = results.get(checkId);
        if (result === undefined) {
          results.set(checkId, {
            scanner: 'isitagentready', checkId, status: page.status, message,
            link: null, pages: [page], messages,
          });
          continue;
        }
        result.pages.push(page);
        result.messages!.push(...messages);
        if (RANK[page.status] > RANK[result.status]) {
          result.status = page.status;
          result.message = message;
        }
      }
    }
  }
  return [...results.values()];
}

async function run(input: ScanInput, deps: Deps): Promise<ScannerRun> {
  const responses = new Map<string, Response>();
  const unanswered: UnansweredUrl[] = [];
  const budget = { spent: false };
  const cancel = deps.startTimer(BUDGET_MS, () => { budget.spent = true; });
  for (const [index, url] of input.urls.entries()) {
    try {
      if (index > 0 && !budget.spent) await deps.sleep(PAUSE_MS);
      if (budget.spent) throw new Error('time limit');
      responses.set(url, await scanUrl(url, deps));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      unanswered.push({ url, reason });
      deps.log(`isitagentready: ${url} failed: ${reason}`);
    }
  }
  cancel();
  if (responses.size === 0) {
    const reasons = new Set(unanswered.map(({ reason }) => reason));
    return { scanner: 'isitagentready', available: false, reason: [...reasons].join('; ') };
  }
  return {
    scanner: 'isitagentready',
    available: true,
    scope: 'url-list',
    scopeCount: responses.size,
    ...(unanswered.length > 0 && { unanswered }),
    headline: headline(responses.get(input.urls[0]!)),
    checks: mergeChecks(responses),
    raw: Object.fromEntries(responses),
  };
}

function links(requirement: Record<string, unknown>): DetailLink[] {
  const specs: unknown[] = Array.isArray(requirement.specUrls) ? requirement.specUrls : [];
  return [
    ...specs.map((url) => ({ label: 'spec', url: text(url) })),
    { label: 'skill', url: text(requirement.skillUrl) },
  ].filter(({ url }) => url !== '');
}

// The requirements for the next level, as the primary URL got them. Those
// of another URL would not belong to the level in the headline.
function detail(raw: unknown, primary: string): DetailBlock[] {
  if (!isObject(raw)) return [];
  if (!Object.hasOwn(raw, primary)) {
    return [{
      kind: 'note',
      text: 'The primary URL did not answer, so there is no level and no list of what the next one requires.',
    }];
  }
  const response = raw[primary];
  const next = isObject(response) ? response.nextLevel : undefined;
  if (!isObject(next) || !Array.isArray(next.requirements)) return [];
  const rows = next.requirements
    .filter(isObject)
    .map((item) => [text(item.check), text(item.shortPrompt), links(item)]);
  if (rows.length === 0) return [];
  return [{
    kind: 'table',
    heading: `To reach Level ${String(next.target)}: ${text(next.name)}`,
    columns: ['Check', 'What to do', 'Links'],
    rows,
  }];
}

export const isitagentready: Adapter = {
  id: 'isitagentready',
  sendsUrlsTo: 'isitagentready.com',
  run,
  detail,
};

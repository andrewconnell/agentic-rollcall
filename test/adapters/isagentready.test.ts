import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { isagentready } from '../../src/adapters/isagentready.ts';
import type { CheckResult, Deps, ScannerRun } from '../../src/types.ts';

interface FixtureCheckpoint {
  id: string;
  checkpoint_id?: string;
  status: string;
  details: string | null;
  applicable?: boolean;
}
interface Fixture {
  domain: string;
  status: string;
  overall_score: number | null;
  letter_grade: string | null;
  categories: Array<{
    label: string;
    score: number | null;
    max_score: number;
    checkpoints: FixtureCheckpoint[];
  }>;
  training_exposure: { checks: Array<{ id: string; status: string }> };
}

function fixture(): Fixture {
  const path = new URL('../fixtures/isagentready/completed.json', import.meta.url);
  return JSON.parse(readFileSync(path, 'utf8')) as Fixture;
}

const HOME = 'https://www.andrewconnell.com/';
const ARTICLE = 'https://www.andrewconnell.com/articles/example/';
const ABOUT = 'https://www.andrewconnell.com/about/';
const API = 'https://isagentready.com/api/v1/scan';

function started(extra: object = {}): Response {
  const body = { id: 'scan', domain: 'andrewconnell.com', status: 'pending', ...extra };
  return new Response(JSON.stringify(body), { status: 202 });
}

// A completed scan with these checkpoints in one category.
function completed(...checkpoints: unknown[]): object {
  return {
    ...fixture(),
    categories: [{ label: 'One', score: 1, max_score: 2, checkpoints }],
    training_exposure: undefined,
  };
}

// The transport under the SDK: answers the requests in order.
function stub(...answers: unknown[]) {
  const queue = [...answers];
  const fetch = vi.fn<typeof globalThis.fetch>(async () => {
    const answer = queue.shift();
    if (answer instanceof Error) throw answer;
    if (answer instanceof Response) return answer;
    return new Response(JSON.stringify(answer));
  });
  return { fetch, sleep: vi.fn(async (_ms: number) => {}), log: vi.fn(), startTimer: vi.fn(() => () => {}), lookup: async () => [], idle: () => 0, resolve: async () => [] } satisfies Deps;
}

function scan(deps: Deps, ...urls: string[]): Promise<ScannerRun> {
  return isagentready.run({ urls: urls.length > 0 ? urls : [HOME], afdocsConfig: null, own: null }, deps);
}

function available(run: ScannerRun): Extract<ScannerRun, { available: true }> {
  if (!run.available) throw new Error(`unavailable: ${run.reason}`);
  return run;
}

function reason(run: ScannerRun): string {
  if (run.available) throw new Error('expected an unavailable run');
  return run.reason;
}

function check(run: ScannerRun, checkId: string): CheckResult {
  const found = available(run).checks.find((result) => result.checkId === checkId);
  if (found === undefined) throw new Error(`no check '${checkId}'`);
  return found;
}

describe('isagentready', () => {
  it('names itself and the host it sends URLs to', () => {
    expect(isagentready.id).toBe('isagentready');
    expect(isagentready.sendsUrlsTo).toBe('isagentready.com');
  });

  it('maps a completed scan', async () => {
    const final = fixture();
    const checkpoints = final.categories.flatMap((category) => category.checkpoints);
    const run = available(await scan(stub(started(), final)));

    expect(run.scanner).toBe('isagentready');
    expect(run.scope).toBe('site');
    expect(run.headline).toEqual({
      kind: 'score', score: final.overall_score, grade: final.letter_grade,
    });
    expect(run.raw).toEqual(final);
    expect(run.checks.map((result) => result.checkId)).toEqual([
      ...checkpoints.map((item) => item.checkpoint_id ?? item.id),
      ...final.training_exposure.checks.map((item) => item.id),
    ]);
    expect(run.checks.every((result) => result.pages.length === 0)).toBe(true);
    expect(check(run, 'ia.robots-txt')).toEqual({
      scanner: 'isagentready',
      checkId: 'ia.robots-txt',
      status: 'pass',
      message: checkpoints.find((item) => item.checkpoint_id === 'ia.robots-txt')?.details,
      link: 'https://isagentready.com/en/methodology/checkpoints/ia.robots-txt',
      pages: [],
    });
    expect(check(run, 'ia.llms-txt').status).toBe('pass');
    expect(check(run, 'ia.ai-crawler-directives').status).toBe('fail');
    expect(check(run, 'ia.hsts').status).toBe('warn');
    expect(check(run, 'ia.x402').status).toBe('skip');
  });

  it('reports each training exposure check as skipped', async () => {
    const final = fixture();
    const run = await scan(stub(started(), final));

    expect(final.training_exposure.checks.length).toBeGreaterThan(0);
    for (const { id, status } of final.training_exposure.checks) {
      expect(check(run, id)).toEqual({
        scanner: 'isagentready',
        checkId: id,
        status: 'skip',
        message: `exposure status: ${status}`,
        link: null,
        pages: [],
      });
    }
  });

  it.each([
    ['is absent', undefined],
    ['is null', null],
    ['has no checks', { summary: 'x' }],
  ])('maps the categories when training_exposure %s', async (_name, training_exposure) => {
    const body = { ...completed({ id: 'x', status: 'pass' }), training_exposure };
    const run = available(await scan(stub(started(), body)));

    expect(run.checks.map((result) => result.checkId)).toEqual(['x']);
  });

  it('says when an exposure check has no status', async () => {
    const training_exposure = { checks: [{ id: 'te.1' }] };
    const run = await scan(stub(started(), { ...completed(), training_exposure }));

    expect(check(run, 'te.1').message).toBe('exposure status: not given');
  });

  it.each([
    ['is not an object', 1],
    ['has checks that are not a list', { checks: {} }],
    ['has a check that is not an object', { checks: [null] }],
    ['has a check without an id', { checks: [{ status: 'found' }] }],
  ])('is unavailable when training_exposure %s', async (_name, training_exposure) => {
    const body = { ...completed(), training_exposure };

    expect(reason(await scan(stub(started(), body)))).toContain('unexpected response');
  });

  it.each([
    ['pass', undefined, 'pass'],
    ['partial', true, 'warn'],
    ['fail', true, 'fail'],
    ['skip', true, 'skip'],
    ['fail', false, 'skip'],
    ['later', true, 'error'],
  ])('reads status %s with applicable %s as %s', async (status, applicable, expected) => {
    const run = await scan(stub(started(), completed({ id: 'x', status, applicable })));

    expect(check(run, 'x')).toMatchObject({ status: expected, message: '' });
  });

  it('takes checkpoint_id over id', async () => {
    const run = await scan(
      stub(started(), completed({ id: '1.1', checkpoint_id: 'ia.a' }, { id: 'ia.b', checkpoint_id: null })),
    );

    expect(available(run).checks.map((result) => result.checkId)).toEqual(['ia.a', 'ia.b']);
  });

  it.each([
    ['no address', undefined],
    ['another host', 'https://example.com/checkpoints/x'],
    ['not https', 'http://isagentready.com/en/methodology/checkpoints/x'],
    ['not a URL', 'x'],
  ])('gives no link for %s', async (_name, detail_url) => {
    const run = await scan(stub(started(), completed({ id: 'x', status: 'pass', detail_url })));

    expect(check(run, 'x').link).toBeNull();
  });

  it('sends only the primary URL', async () => {
    const deps = stub(started(), fixture());
    await scan(deps, HOME, ARTICLE, ABOUT);

    expect(deps.fetch.mock.calls.map(([url]) => url)).toEqual([API, `${API}/andrewconnell.com`]);
    expect(deps.fetch.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ url: HOME }),
    });
  });

  it('says when the server answers with an earlier scan', async () => {
    const earlier = { ...fixture(), scanned_at: '2026-12-30T09:54:52.427000Z' };
    const deps = stub(earlier, earlier); // the start answers 200, completed
    expect(available(await scan(deps)).earlierScan).toEqual({ at: '2026-12-30T09:54:52.427Z' });
    expect(deps.log).toHaveBeenCalledWith(
      'isagentready: no new scan; the result is from 2026-12-30 09:54 UTC',
    );
  });

  it.each([null, 'soon', 7])('says so without a time when the time is %j', async (scanned_at) => {
    const earlier = { ...fixture(), scanned_at };
    const deps = stub(earlier, earlier);
    expect(available(await scan(deps)).earlierScan).toEqual({ at: null });
    expect(deps.log).toHaveBeenCalledWith(
      'isagentready: no new scan; the result is from an unknown time',
    );
  });

  it('says nothing of an earlier scan when it started a new one', async () => {
    const deps = stub(started(), { ...fixture(), scanned_at: '2026-12-30T09:54:52.427000Z' });
    expect(available(await scan(deps))).not.toHaveProperty('earlierScan');
    expect(deps.log).not.toHaveBeenCalled();
  });

  it('waits as the server asks, with the given sleep', async () => {
    const deps = stub(
      started({ retry_after: 7 }),
      started({ status: 'running', retry_after: 9 }),
      fixture(),
    );
    available(await scan(deps));

    expect(deps.sleep.mock.calls).toEqual([[7000], [9000]]);
  });

  it.each([
    ['null score', { overall_score: null }],
    ['no grade', { letter_grade: null }],
  ])('gives no headline on a %s', async (_name, change) => {
    const run = available(await scan(stub(started(), { ...fixture(), ...change })));

    expect(run.headline).toBeNull();
    expect(run.checks.length).toBeGreaterThan(0);
  });

  it.each([
    [{ 'retry-after': '120' }, 'rate limited, retry after 120 seconds'],
    [{}, 'rate limited'],
  ])('is unavailable when the start is rate limited (%o)', async (headers, expected) => {
    const deps = stub(new Response('{}', { status: 429, headers }));
    const run = await scan(deps);

    expect(run).toEqual({ scanner: 'isagentready', available: false, reason: expected });
    expect(deps.fetch).toHaveBeenCalledOnce();
    expect(deps.log).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(expected));
  });

  it.each(['failed', 'canceled'])('is unavailable when the scan ends %s', async (status) => {
    const run = await scan(stub(started(), started({ status })));

    expect(reason(run)).toContain(status);
  });

  it.each([
    ['the start fails', [new Response('oops', { status: 500 })], '500'],
    ['the network fails', [new Error('getaddrinfo ENOTFOUND')], 'getaddrinfo ENOTFOUND'],
    ['a poll fails', [started(), new Response('oops', { status: 502 })], '502'],
  ])('is unavailable when %s', async (_name, answers, expected) => {
    expect(reason(await scan(stub(...answers)))).toContain(expected);
  });

  it.each([
    ['no categories', undefined],
    ['a category that is not an object', [null]],
    ['a category without checkpoints', [{ label: 'One' }]],
    ['a checkpoint that is not an object', [{ checkpoints: [1] }]],
    ['a checkpoint without an id', [{ checkpoints: [{ status: 'pass' }] }]],
  ])('is unavailable on a result with %s', async (_name, categories) => {
    const deps = stub(started(), { ...fixture(), categories });

    expect(reason(await scan(deps))).toContain('unexpected response');
    expect(deps.log).toHaveBeenCalledOnce();
  });
});

describe('isagentready.detail', () => {
  const detail = (raw: unknown) => isagentready.detail(raw, HOME);

  it('lists the score of each category', () => {
    const final = fixture();

    expect(detail(final)).toEqual([{
      kind: 'table',
      heading: 'Score by category',
      columns: ['Category', 'Score'],
      rows: final.categories.map(({ label, score, max_score }) => [label, `${score}/${max_score}`]),
    }]);
  });

  it('marks a missing score', () => {
    expect(detail({
      categories: [{ label: 'a | b\nc', score: null, max_score: 3 }, null],
    })).toMatchObject([{ rows: [['a | b\nc', '–/3']] }]);
  });

  it.each([
    ['there are no categories', { categories: [] }],
    ['categories is not a list', {}],
    ['raw is not an object', undefined],
  ])('adds nothing when %s', (_name, raw) => {
    expect(detail(raw)).toEqual([]);
  });
});

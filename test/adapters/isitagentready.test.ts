import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { isitagentready } from '../../src/adapters/isitagentready.ts';
import type { CheckResult, Deps, ScannerRun } from '../../src/types.ts';

interface Fixture {
  level: number;
  levelName: string;
  checks: Record<string, Record<string, { status: string; message: string }>>;
  nextLevel: { target: number; name: string; requirements: Array<{ check: string }> } | null;
}

function fixture(name: string): Fixture {
  const path = new URL(`../fixtures/isitagentready/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(path, 'utf8')) as Fixture;
}

const HOME = 'https://www.andrewconnell.com/';
const ARTICLE = 'https://www.andrewconnell.com/articles/example/';
const ABOUT = 'https://www.andrewconnell.com/about/';

function keys(response: Fixture): string[] {
  return Object.values(response.checks).flatMap((group) => Object.keys(group));
}

// Answers the calls in order. A string is the body as sent.
function stub(...answers: Array<unknown>) {
  const queue = [...answers];
  const fetch = vi.fn<typeof globalThis.fetch>(async () => {
    const answer = queue.shift();
    if (answer instanceof Error) throw answer;
    if (answer instanceof Response) return answer;
    return new Response(typeof answer === 'string' ? answer : JSON.stringify(answer));
  });
  const cancel = vi.fn();
  const startTimer = vi.fn((_ms: number, _expire: () => void) => cancel);
  const deps = { fetch, sleep: vi.fn(async () => {}), log: vi.fn(), startTimer, cancel } satisfies Deps & { cancel: unknown };
  return deps;
}

function scan(deps: Deps, ...urls: string[]): Promise<ScannerRun> {
  return isitagentready.run({ urls, afdocsConfig: null }, deps);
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

describe('isitagentready', () => {
  it('names itself and the host it sends URLs to', () => {
    expect(isitagentready.id).toBe('isitagentready');
    expect(isitagentready.sendsUrlsTo).toBe('isitagentready.com');
  });

  it('maps one scanned URL', async () => {
    const home = fixture('home');
    const deps = stub(home);
    const run = available(await scan(deps, HOME));

    expect(run.scanner).toBe('isitagentready');
    expect(run.scope).toBe('url-list');
    expect(run.scopeCount).toBe(1);
    expect(run).not.toHaveProperty('unanswered');
    expect(run.headline).toEqual({ kind: 'level', level: home.level, name: home.levelName });
    expect(run.checks.map((result) => result.checkId)).toEqual(keys(home));
    expect(run.raw).toEqual({ [HOME]: home });
    expect(check(run, 'robotsTxt')).toEqual({
      scanner: 'isitagentready',
      checkId: 'robotsTxt',
      status: 'pass',
      message: home.checks.discoverability?.robotsTxt?.message,
      link: null,
      pages: [{ url: HOME, status: 'pass' }],
      messages: [],
    });
    expect(check(run, 'oauthDiscovery').status).toBe('fail');
    expect(check(run, 'webBotAuth').status).toBe('skip');
    expect(deps.sleep).not.toHaveBeenCalled();
  });

  it('posts the URL as JSON with a time limit', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const deps = stub(fixture('home'));
    await scan(deps, HOME);

    expect(timeout).toHaveBeenCalledWith(60_000);
    expect(deps.fetch).toHaveBeenCalledWith('https://isitagentready.com/api/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: HOME }),
      signal: timeout.mock.results[0]?.value,
    });
    timeout.mockRestore();
  });

  it.each([
    ['the primary URL', 'fail', 'pass'],
    ['a later URL', 'pass', 'fail'],
  ])('takes the worst status when %s fails', async (_name, first, second) => {
    const home = fixture('home');
    const article = fixture('article');
    Object.assign(home.checks.discoverability!.robotsTxt!, { status: first, message: first });
    Object.assign(article.checks.discoverability!.robotsTxt!, { status: second, message: second });
    const run = await scan(stub(home, article), HOME, ARTICLE);

    expect(check(run, 'robotsTxt')).toMatchObject({
      status: 'fail',
      message: 'fail',
      pages: [{ url: HOME, status: first }, { url: ARTICLE, status: second }],
    });
    expect(available(run).checks.every((result) => result.pages.length === 2)).toBe(true);
    expect(available(run).raw).toEqual({ [HOME]: home, [ARTICLE]: article });
  });

  it('keeps the message of every URL that fails', async () => {
    const responses = ([['fail', 'One.'], ['pass', 'Fine.'], ['fail', 'Two.']] as const).map(([status, message]) => {
      const response = fixture('home');
      Object.assign(response.checks.discoverability!.robotsTxt!, { status, message });
      return response;
    });
    const run = await scan(stub(...responses), HOME, ARTICLE, ABOUT);

    expect(check(run, 'robotsTxt')).toMatchObject({ status: 'fail', message: 'One.', messages: ['One.', 'Two.'] });
  });

  it('takes the headline from the primary URL', async () => {
    const article = { ...fixture('article'), level: 1, levelName: 'Basic' };
    const home = fixture('home');
    const run = available(await scan(stub(home, article), HOME, ARTICLE));

    expect(run.headline).toEqual({ kind: 'level', level: home.level, name: home.levelName });
  });

  it('scans one URL at a time, waiting between them', async () => {
    const order: string[] = [];
    const deps = stub(fixture('home'), fixture('article'));
    const answer = deps.fetch.getMockImplementation()!;
    deps.fetch.mockImplementation(async (...args) => {
      order.push('fetch');
      const response = await answer(...args);
      order.push('answer');
      return response;
    });
    deps.sleep.mockImplementation(async () => {
      order.push('sleep');
    });
    await scan(deps, HOME, ARTICLE);

    expect(order).toEqual(['fetch', 'answer', 'sleep', 'fetch', 'answer']);
    expect(deps.sleep).toHaveBeenCalledExactlyOnceWith(2000);
  });

  it.each([
    ['a body that is not JSON', '<html>busy</html>', 'invalid JSON'],
    ['JSON without checks', { level: 1 }, 'unexpected response'],
    ['JSON that is not an object', 'null', 'unexpected response'],
    ['a check group that is not an object', { checks: { discovery: 1 } }, 'unexpected response'],
    ['HTTP 500', new Response('oops', { status: 500 }), '500'],
    ['a rejected fetch', new Error('getaddrinfo ENOTFOUND'), 'getaddrinfo ENOTFOUND'],
  ])('is unavailable on %s', async (_name, answer, expected) => {
    const deps = stub(answer);
    const run = await scan(deps, HOME);

    expect(run).toMatchObject({ scanner: 'isitagentready', available: false });
    expect(reason(run)).toContain(expected);
    expect(deps.log).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(HOME));
  });

  it('gives a reason when what is thrown is not an Error', async () => {
    const deps = stub();
    deps.fetch.mockRejectedValue('socket closed');

    expect(reason(await scan(deps, HOME))).toBe('socket closed');
  });

  it('keeps the URLs that answered when another fails', async () => {
    const home = fixture('home');
    const deps = stub(home, new Error('timed out'));
    const run = available(await scan(deps, HOME, ARTICLE));

    expect(run.checks.map((result) => result.checkId)).toEqual(keys(home));
    expect(check(run, 'robotsTxt').pages).toEqual([{ url: HOME, status: 'pass' }]);
    expect(run.raw).toEqual({ [HOME]: home });
    expect(run.scopeCount).toBe(1);
    expect(run.unanswered).toEqual([{ url: ARTICLE, reason: 'timed out' }]);
    expect(deps.log).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(ARTICLE));
  });

  it('gives no headline when the primary URL fails', async () => {
    const deps = stub(new Error('timed out'), fixture('article'));
    const run = available(await scan(deps, HOME, ARTICLE));

    expect(run.headline).toBeNull();
    expect(run.unanswered).toEqual([{ url: HOME, reason: 'timed out' }]);
    expect(check(run, 'robotsTxt').pages).toEqual([{ url: ARTICLE, status: 'pass' }]);
  });

  it('sends no more URLs once its time is spent, and keeps the answers it has', async () => {
    const home = fixture('home');
    const deps = stub(home);
    const answer = deps.fetch.getMockImplementation()!;
    deps.fetch.mockImplementation(async (...args) => {
      deps.startTimer.mock.calls[0]![1]();
      return answer(...args);
    });
    const run = available(await scan(deps, HOME, ARTICLE, ABOUT));

    expect(deps.fetch).toHaveBeenCalledOnce();
    expect(deps.sleep).not.toHaveBeenCalled();
    expect(run.scopeCount).toBe(1);
    expect(run.headline).toEqual({ kind: 'level', level: home.level, name: home.levelName });
    expect(run.unanswered).toEqual([
      { url: ARTICLE, reason: 'time limit' }, { url: ABOUT, reason: 'time limit' },
    ]);
  });

  it('sends no URL when its time runs out in the pause before it', async () => {
    const deps = stub(fixture('home'), fixture('article'));
    deps.sleep.mockImplementation(async () => deps.startTimer.mock.calls[0]![1]());
    const run = available(await scan(deps, HOME, ARTICLE));

    expect(deps.fetch).toHaveBeenCalledOnce();
    expect(run.unanswered).toEqual([{ url: ARTICLE, reason: 'time limit' }]);
  });

  it('leaves room for one last request before the 10 minute deadline of the run', async () => {
    const deps = stub(fixture('home'));
    await scan(deps, HOME);

    expect(deps.startTimer).toHaveBeenCalledOnce();
    expect(deps.startTimer.mock.calls[0]![0]).toBeLessThan(10 * 60_000 - 60_000);
    expect(deps.cancel).toHaveBeenCalledOnce();
  });

  it('gives each reason once when no URL answers', async () => {
    const deps = stub(new Error('timed out'), new Error('timed out'), new Error('refused'));

    expect(reason(await scan(deps, HOME, ARTICLE, ABOUT))).toBe('timed out; refused');
  });

  it('reports a check it cannot read as an error, not dropped', async () => {
    const run = await scan(
      stub({ checks: { discovery: { added: { status: 'later' }, broken: null } } }),
      HOME,
    );

    expect(available(run).headline).toBeNull();
    expect(check(run, 'added')).toMatchObject({ status: 'error', message: '' });
    expect(check(run, 'broken')).toMatchObject({ status: 'error', message: '' });
  });
});

describe('isitagentready.renderDetail', () => {
  it('lists the requirements for the next level', () => {
    const home = fixture('home');
    const other = { nextLevel: { target: 9, name: 'Other', requirements: [{ check: 'other' }] } };
    const detail = isitagentready.renderDetail({ [ARTICLE]: other, [HOME]: home }, HOME);
    const { target, name, requirements } = home.nextLevel!;
    const rows = detail.split('\n').filter((line) => line.startsWith('|')).slice(2);

    expect(detail).toContain(`### To reach Level ${target}: ${name}`);
    expect(rows).toHaveLength(requirements.length);
    requirements.forEach((requirement, index) => {
      expect(rows[index]).toContain(`| ${requirement.check} |`);
    });
    expect(rows[0]).toContain('[spec](https://');
    expect(rows[0]).toContain('[skill](https://isitagentready.com/');
  });

  it('keeps a cell on one row and links only web addresses', () => {
    const detail = isitagentready.renderDetail({
      [HOME]: {
        nextLevel: {
          target: 2,
          name: 'Two',
          requirements: [
            { check: 'a', shortPrompt: 'x | y\nz', specUrls: ['javascript:alert(1)'] },
            { check: 'b' },
            null,
          ],
        },
      },
    }, HOME);

    expect(detail).toContain('| a | x \\| y z |  |');
    expect(detail).toContain('| b |  |  |');
    expect(detail).not.toContain('javascript:');
  });

  it.each([
    ['there is no next level', { [HOME]: { nextLevel: null } }],
    ['there are no requirements', { [HOME]: { nextLevel: { target: 2, name: 'Two', requirements: [] } } }],
    ['the next level is not an object', { [HOME]: { nextLevel: 2 } }],
    ['the response is not an object', { [HOME]: null }],
    ['raw is not an object', undefined],
  ])('adds nothing when %s', (_name, raw) => {
    expect(isitagentready.renderDetail(raw, HOME)).toBe('');
  });

  it('cuts a long text of the scanner', () => {
    const long = 'x'.repeat(5000);
    const nextLevel = { target: 2, name: long, requirements: [{ check: 'a', shortPrompt: long }] };
    const detail = isitagentready.renderDetail({ [HOME]: { nextLevel } }, HOME);

    expect(detail.match(/x+…/g)).toHaveLength(2);
    expect(detail.length).toBeLessThan(5000);
  });

  it('says that the primary URL did not answer, and shows no requirements of another', () => {
    const detail = isitagentready.renderDetail({ [ARTICLE]: fixture('article') }, HOME);

    expect(detail).toContain('The primary URL did not answer');
    expect(detail).not.toContain('To reach Level');
    expect(detail).not.toContain('|');
  });
});

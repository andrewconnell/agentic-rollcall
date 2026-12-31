import { describe, expect, it, vi } from 'vitest';
import type { Addon, AddonRun, ReadEnv } from '../../src/addons/addon.ts';
import { ADDONS, runAddons } from '../../src/addons/index.ts';
import { loadCatalog } from '../../src/catalog.ts';
import { MESSAGE_CAP } from '../../src/render/markdown.ts';
import { ADDON_IDS } from '../../src/types.ts';
import { formsOf, KEY, piecesOf, settle, stubDeps } from './stub.ts';

const FOUND: Extract<AddonRun, { available: true }> = {
  available: true, asOf: 'as of then', findings: [{ id: 'an issue', message: 'An issue', level: null, count: 1, countField: 'pages' }],
};
const OWN = { site: 'https://a.test/', local: false, addons: { ahrefs: { project: 1234567 } } };
const CALLING = "ahrefs: calling api.a.test, b.test for Stub's own data; no URL of the site is sent";

type Run = Addon<'ahrefs'>['run'];

function start({ run = async () => FOUND, env = { THE_KEY: KEY }, own = {}, secrets = ['THE_KEY'], resolve }: {
  run?: Run; env?: Record<string, string>; own?: Partial<typeof OWN>; secrets?: string[]; resolve?: () => Promise<string[]>;
} = {}) {
  const stub = stubDeps(() => Response.json({}));
  if (resolve !== undefined) stub.deps.resolve = resolve;
  const readEnv = vi.fn<ReadEnv>((name) => env[name]);
  const spy = vi.fn<Run>(run);
  const addon: Addon<'ahrefs'> = {
    id: 'ahrefs', title: 'Stub', secrets, hosts: ['api.a.test', 'b.test'], parseOptions: () => ({ project: 1 }), run: spy,
  };
  return { ...stub, readEnv, run: spy, results: runAddons({ ...OWN, ...own }, stub.deps, readEnv, { ahrefs: addon }) };
}
const unavailable = (reason: string) => [{ addon: 'ahrefs', available: false, reason }];

describe('ADDONS', () => {
  it('has each add-on under its id, with the title that the reports use', () => {
    const titles = new Map(loadCatalog().sources.map(({ id, title }) => [id, title]));
    expect(Object.keys(ADDONS)).toEqual(ADDON_IDS);
    for (const id of ADDON_IDS) expect(ADDONS[id]).toMatchObject({ id, title: titles.get(id) });
  });
});

describe('runAddons', () => {
  it('runs a named add-on with its options and the site, and gives its answer', async () => {
    const { results, run, logged, deps, timers } = start();
    expect(await results).toEqual([{ addon: 'ahrefs', ...FOUND }]);
    expect(run).toHaveBeenCalledExactlyOnceWith({ site: OWN.site }, { project: 1234567 }, { ...deps, log: expect.any(Function) }, expect.any(Function));
    expect(logged).toEqual([CALLING]);
    expect(timers.map(({ ms, cancelled }) => [ms, cancelled])).toEqual([[60_000, true]]);
  });

  it('runs nothing when the config file names no add-on', async () => {
    const { results, run, readEnv, logged } = start({ own: { addons: {} as typeof OWN.addons } });
    expect(await results).toEqual([]);
    expect(run).not.toHaveBeenCalled();
    expect(readEnv).not.toHaveBeenCalled();
    expect(logged).toEqual([]);
  });

  it('names the hosts before the add-on starts', async () => {
    const { results, logged } = start({ run: async (_target, _options, { log }) => { log('running'); return FOUND; } });
    await results;
    expect(logged).toEqual([CALLING, 'running']);
  });

  it.each<[string, Partial<typeof OWN>, string[]?]>([
    ['a local site', { site: 'http://localhost:8787/', local: true }],
    ['a private address', { site: 'http://10.0.0.1/', local: true }],
    ['a container by its name', { site: 'http://web:8080/', local: false }],
    ['a name of a private network', { site: 'https://build.corp/', local: false }],
    ['a public name that leads to a private address', {}, ['93.184.216.34', '10.0.0.5']],
    ['a public name that leads to this machine by IPv6', {}, ['fe80::1%eth0']],
  ])('neither reads a secret nor sends anything for %s', async (_name, own, addresses) => {
    const { results, run, readEnv, asked, logged } = start({ own, resolve: async () => addresses ?? ['93.184.216.34'] });
    expect(await results).toEqual(unavailable('needs the public site'));
    expect(run).not.toHaveBeenCalled();
    expect(readEnv).not.toHaveBeenCalled();
    expect(asked).toEqual([]);
    expect(logged).toEqual(['ahrefs: unavailable: needs the public site']);
  });

  it.each<[string, () => Promise<string[]>]>([
    ['has no address', async () => []], ['cannot be resolved', () => Promise.reject(new Error('EAI_AGAIN'))],
    ['has a public address', async () => ['93.184.216.34']],
  ])('runs for a site whose name %s, as the scanner does', async (_name, resolve) => {
    expect(await start({ resolve }).results).toEqual([{ addon: 'ahrefs', ...FOUND }]);
  });

  it('counts the time a name takes to resolve, and starts nothing after the limit', async () => {
    let answer!: (addresses: string[]) => void;
    const { results, run, timers, logged, readEnv } = start({ resolve: () => new Promise((resolve) => { answer = resolve; }) });
    await settle();
    timers[0]!.expire();
    expect(await results).toEqual(unavailable('no result within the 60 second limit'));
    answer(['93.184.216.34']);
    await settle();
    expect(run).not.toHaveBeenCalled();
    expect(readEnv).not.toHaveBeenCalled();
    expect(logged).toEqual(['ahrefs: unavailable: no result within the 60 second limit']);
  });

  it.each<[string, Record<string, string>, string]>([
    ['no key', {}, 'THE_KEY is not set'],
    ['a key of spaces', { THE_KEY: '  \n' }, 'THE_KEY is not set'],
    ['a key that is too short', { THE_KEY: 'test-key-0000' }, 'THE_KEY is shorter than 20 characters or holds common words, so it is not used'],
    ['a line break in the key', { THE_KEY: 'test-key\n-0000' }, 'THE_KEY holds a character that a key cannot have'],
    ['a typographic quote in the key', { THE_KEY: 'test-key“-0000' }, 'THE_KEY holds a character that a key cannot have'],
  ])('does not start with %s', async (_name, env, reason) => {
    const { results, run, asked, logged } = start({ env });
    expect(await results).toEqual(unavailable(reason));
    expect(run).not.toHaveBeenCalled();
    expect(asked).toEqual([]);
    expect(logged).toEqual([`ahrefs: unavailable: ${reason}`]);
    expect(JSON.stringify([await results, logged])).not.toMatch(/test-key|0000/);
  });

  it('gives the add-on its own secrets only, trimmed, each read once', async () => {
    const answers: unknown[] = [];
    const { results, readEnv } = start({
      env: { THE_KEY: `${KEY}\n`, SECOND: ' Zq7Lw2Vb9Rt4Xc6Np8Ys ', PATH: '/bin' },
      secrets: ['THE_KEY', 'SECOND'],
      run: async (_target, _options, _deps, env) => {
        answers.push(...['THE_KEY', 'SECOND', 'PATH', 'THE_KEY'].map(env));
        return FOUND;
      },
    });
    await results;
    expect(answers).toEqual([KEY, 'Zq7Lw2Vb9Rt4Xc6Np8Ys', undefined, KEY]);
    expect(readEnv.mock.calls).toEqual([['THE_KEY'], ['SECOND']]);
  });

  const told = `invalid header "Bearer ${KEY}"`;
  it.each<[string, Run]>([
    ['rejects with an error', async () => { throw new Error(told, { cause: new Error(told) }); }],
    ['rejects with text', () => Promise.reject(told)],
    ['throws nothing at all', async () => { throw undefined; }],
    ['throws before it gives a promise', () => { throw new Error(told); }],
  ])('makes an add-on that %s unavailable, and passes nothing of it on', async (_name, run) => {
    const { results, logged, timers } = start({ run });
    expect(await results).toEqual(unavailable('unexpected error'));
    expect(logged).toEqual([CALLING, 'ahrefs: unavailable: unexpected error']);
    expect(piecesOf(KEY, [await results, logged])).toEqual([]);
    expect(timers[0]!.cancelled).toBe(true);
  });

  it('gives up on an add-on that never settles after 60 seconds, and ignores what it does later', async () => {
    let fail!: (error: Error) => void;
    const { results, timers, logged } = start({ run: () => new Promise((_, reject) => { fail = reject; }) });
    await settle();
    expect(timers.map(({ ms, cancelled }) => [ms, cancelled])).toEqual([[60_000, false]]);
    timers[0]!.expire();
    expect(await results).toEqual(unavailable('no result within the 60 second limit'));
    expect(timers[0]!.cancelled).toBe(true);
    fail(new Error(told));
    await settle();       // vitest fails on a rejection that nobody handles
    expect(logged).toEqual([CALLING, 'ahrefs: unavailable: no result within the 60 second limit']);
  });

  it('logs the note of an add-on, and gives it on', async () => {
    const { results, logged } = start({ run: async () => ({ ...FOUND, note: 'the list may be cut short' }) });
    expect(await results).toEqual([{ addon: 'ahrefs', ...FOUND, note: 'the list may be cut short' }]);
    expect(logged).toEqual([CALLING, 'ahrefs: note: the list may be cut short']);
  });

  it('does not reject when the reader of secrets or the log throws', async () => {
    const { deps } = stubDeps(() => Response.json({}));
    const fail = () => { throw new Error(told); };
    expect(await runAddons(OWN, deps, fail)).toEqual(unavailable('unexpected error'));
    expect(await runAddons(OWN, { ...deps, log: fail }, () => KEY)).toEqual(unavailable('unexpected error'));
    expect(await runAddons(OWN, { ...deps, log: fail }, () => undefined)).toEqual(unavailable('AHREFS_API_KEY is not set'));
  });

  it('logs the reason that an add-on gives', async () => {
    const { results, logged } = start({ run: async () => ({ available: false, reason: 'a.test answered 503' }) });
    expect(await results).toEqual(unavailable('a.test answered 503'));
    expect(logged).toEqual([CALLING, 'ahrefs: unavailable: a.test answered 503']);
  });
});

// whatever add-on gave it, and also one that checks nothing itself
describe('runAddons: the key in what an add-on gives', () => {
  const SECRET = 'ahk_Zq7Lw2Vb9Rt4Xc6Np8Ys';
  const HELD = 'some text held the key and is left out';
  const [ONE] = FOUND.findings as [typeof FOUND.findings[0]];
  const giving = async (run: AddonRun, secrets: Record<string, string> = { THE_KEY: SECRET }) => {
    const { results, logged } = start({ run: async () => run, env: secrets, secrets: Object.keys(secrets) });
    const [result] = await results;
    return { result, logged };
  };

  it.each(formsOf(SECRET))('leaves out every text that holds it %s', async (_name, form) => {
    const text = `a ${form} b`;
    const cases: Array<[AddonRun, unknown]> = [
      [{ available: false, reason: text }, { available: false, reason: 'the reason held the key and is left out' }],
      [{ ...FOUND, asOf: text }, { ...FOUND, asOf: 'as of a time that is not known', note: HELD }],
      [{ ...FOUND, note: text }, { ...FOUND, note: HELD }],
      [{ ...FOUND, findings: [{ ...ONE, level: text }] }, { ...FOUND, note: HELD }],
      ...(['id', 'message', 'countField'] as const).map((field): [AddonRun, unknown] => [
        { ...FOUND, note: 'n', findings: [{ ...ONE, [field]: text }, ONE] }, { ...FOUND, note: `n; ${HELD}` },
      ]),
    ];
    for (const [given, expected] of cases) {
      const { result, logged } = await giving(given);
      expect(result).toEqual({ addon: 'ahrefs', ...expected as object });
      expect(piecesOf(form, [result, logged])).toEqual([]);
    }
  });

  it.each<[string, number | undefined, string]>([
    ['the status of a refusal', 401, 'the key was refused (401)'],
    ['the status of another refusal', 503, 'the service refused the request (503)'],
    ['no status', undefined, 'the reason held the key and is left out'],
    ...[Number(`1${'2'.repeat(20)}`), 99, 600, 401.5, NaN].map((status): [string, number, string] =>
      [`what is no status, ${status}`, status, 'the reason held the key and is left out']),
  ])('says in place of a reason that holds it %s', async (_name, status, reason) => {
    const run: AddonRun = { available: false, reason: `check ${SECRET}`, ...(status !== undefined && { status }) };
    expect((await giving(run)).result).toEqual(unavailable(reason)[0]);
    expect((await giving({ ...run, reason: 'x' })).result).toEqual(unavailable('x')[0]);
  });

  it('finds pieces of it that stand side by side in the texts of one finding', async () => {
    // 7 characters each, which no text alone is refused for
    const pieces = { message: SECRET.slice(0, 7), level: SECRET.slice(7, 14), countField: SECRET.slice(14, 21) };
    const given = (over: Partial<typeof ONE>) => giving({ ...FOUND, findings: [{ ...ONE, ...over }, ONE] });
    for (const over of [
      pieces, { message: pieces.message, level: pieces.level }, { id: pieces.message, message: pieces.level },
      { message: pieces.message, countField: pieces.level },
    ]) {
      expect((await given(over)).result).toEqual({ addon: 'ahrefs', ...FOUND, note: HELD });
    }
    const one = { message: pieces.message };
    expect((await given(one)).result).toEqual({ addon: 'ahrefs', ...FOUND, findings: [{ ...ONE, ...one }, ONE] });
  });

  it('knows each secret of an add-on with several', async () => {
    const second = 'Yb5Kd8Mf3Hj6Pn2Qs9Tw';
    const { result } = await giving({ ...FOUND, asOf: second }, { THE_KEY: SECRET, SECOND: second });
    expect(result).toMatchObject({ asOf: 'as of a time that is not known' });
  });

  it('passes on no field that it does not know', async () => {
    const run = { ...FOUND, debug: SECRET, findings: [Object.assign({}, ONE, { request: SECRET })] } as AddonRun;
    expect((await giving(run)).result).toEqual({ addon: 'ahrefs', ...FOUND });
    expect((await giving({ available: false, reason: 'x', debug: SECRET } as AddonRun)).result).toEqual({ addon: 'ahrefs', available: false, reason: 'x' });
  });

  it('makes an answer of the wrong shape an unexpected error', async () => {
    expect((await giving({ available: true, asOf: 'x' } as AddonRun)).result).toEqual(unavailable('unexpected error')[0]);
  });

  it('cuts every text', async () => {
    const long = 'x'.repeat(MESSAGE_CAP + 1);
    const cut = `${'x'.repeat(MESSAGE_CAP)}…`;
    const { result } = await giving({
      available: true, asOf: long, note: long, findings: [{ id: long, message: long, level: long, count: 1, countField: long }],
    });
    expect(result).toEqual({
      addon: 'ahrefs', available: true, asOf: cut, note: cut, findings: [{ id: cut, message: cut, level: cut, count: 1, countField: cut }],
    });
    expect((await giving({ available: false, reason: long })).result).toMatchObject({ reason: cut });
  });

  it('keeps it out of the lines that an add-on logs', async () => {
    const { results, logged } = start({
      env: { THE_KEY: SECRET }, run: async (_target, _options, { log }) => { log(`asking with ${SECRET}`); log('asking'); return FOUND; },
    });
    await results;
    expect(logged).toEqual([CALLING, 'ahrefs: a line that held the key is left out', 'asking']);
  });
});

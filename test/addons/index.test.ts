import { describe, expect, it, vi } from 'vitest';
import type { Addon, AddonRun, ReadEnv } from '../../src/addons/addon.ts';
import { ADDONS, runAddons } from '../../src/addons/index.ts';
import { loadCatalog } from '../../src/catalog.ts';
import { ADDON_IDS } from '../../src/types.ts';
import { KEY, piecesOf, settle, stubDeps } from './stub.ts';

const FOUND: AddonRun = {
  available: true, asOf: 'as of then', findings: [{ id: 'an issue', message: 'An issue', level: null, count: 1, countField: 'pages' }],
};
const OWN = { site: 'https://a.test/', local: false, addons: { ahrefs: { project: 1234567 } } };
const CALLING = "ahrefs: calling api.a.test, b.test for Stub's own data; no URL of the site is sent";

type Run = Addon<'ahrefs'>['run'];

function start({ run = async () => FOUND, env = { THE_KEY: KEY }, own = {}, secrets = ['THE_KEY'] }: {
  run?: Run; env?: Record<string, string>; own?: Partial<typeof OWN>; secrets?: string[];
} = {}) {
  const stub = stubDeps(() => Response.json({}));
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
    expect(run).toHaveBeenCalledExactlyOnceWith({ site: OWN.site }, { project: 1234567 }, deps, expect.any(Function));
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

  it.each([
    ['a local site', { site: 'http://localhost:8787/', local: true }],
    ['a private address', { site: 'http://10.0.0.1/', local: true }],
    ['a container by its name', { site: 'http://web:8080/', local: false }],
    ['a name of a private network', { site: 'https://build.corp/', local: false }],
  ])('neither reads a secret nor sends anything for %s', async (_name, own) => {
    const { results, run, readEnv, asked, logged } = start({ own });
    expect(await results).toEqual(unavailable('needs the public site'));
    expect(run).not.toHaveBeenCalled();
    expect(readEnv).not.toHaveBeenCalled();
    expect(asked).toEqual([]);
    expect(logged).toEqual(['ahrefs: unavailable: needs the public site']);
  });

  it.each<[string, Record<string, string>, string]>([
    ['no key', {}, 'THE_KEY is not set'],
    ['a key of spaces', { THE_KEY: '  \n' }, 'THE_KEY is not set'],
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
      env: { THE_KEY: `${KEY}\n`, SECOND: ' two ', PATH: '/bin' },
      secrets: ['THE_KEY', 'SECOND'],
      run: async (_target, _options, _deps, env) => {
        answers.push(...['THE_KEY', 'SECOND', 'PATH', 'THE_KEY'].map(env));
        return FOUND;
      },
    });
    await results;
    expect(answers).toEqual([KEY, 'two', undefined, KEY]);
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

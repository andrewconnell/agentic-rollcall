import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ahrefs } from '../../src/addons/ahrefs.ts';
import { addonCheckId, loadCatalog } from '../../src/catalog.ts';
import { MESSAGE_CAP } from '../../src/render/markdown.ts';
import { AHREFS_ISSUES } from './ahrefs-names.ts';
import { KEY, piecesOf, settle, stubDeps } from './stub.ts';

// Written by hand from the documented schema. It is no recording of an answer.
const FIXTURE = JSON.parse(readFileSync('test/fixtures/ahrefs/issues.json', 'utf8')) as { issues: unknown[] };
const HOST = 'api.ahrefs.com';
const AS_OF = "as of Ahrefs' last crawl";

function run(answer: Parameters<typeof stubDeps>[0], key: string | undefined = KEY) {
  const stub = stubDeps(answer);
  const env = (name: string) => (name === 'AHREFS_API_KEY' ? key : undefined);
  return { ...stub, result: ahrefs.run({ site: 'https://a.test/' }, { project: 1234567 }, stub.deps, env) };
}
const told = async (data: unknown) => {
  const { result, logged } = run(() => Response.json(data));
  return { result: await result, logged };
};
const issue = (over: Record<string, unknown> = {}) =>
  ({ name: 'Some issue', category: 'AI Discoverability', importance: 'Error', crawled: 3, ...over });
const finding = (over: Record<string, unknown> = {}) =>
  ({ id: 'some issue', message: 'Some issue', level: 'Error', urls: 3, ...over });
const found = (...findings: unknown[]) => ({ available: true, asOf: AS_OF, findings });
const unavailable = (reason: string) => ({ available: false, reason });

describe('ahrefs', () => {
  it('names itself as the catalog does, its one secret and its one host', () => {
    expect(ahrefs).toMatchObject({ id: 'ahrefs', secrets: ['AHREFS_API_KEY'], hosts: [HOST] });
    expect(ahrefs.title).toBe(loadCatalog().sources.find(({ id }) => id === 'ahrefs')!.title);
  });

  it('asks once for the issues of the project, and sends nothing of the site', async () => {
    const { result, asked } = run(() => Response.json(FIXTURE));
    await result;
    expect(asked.map(({ url }) => url)).toEqual(['https://api.ahrefs.com/v3/site-audit/issues?project_id=1234567&output=json']);
    expect(asked[0]!.headers.get('authorization')).toBe(`Bearer ${KEY}`);
  });

  it('gives each issue of the category that has pages, one listed twice as two', async () => {
    const { result, logged } = await told(FIXTURE);
    const names = AHREFS_ISSUES.filter((name) => name !== 'Page lost AI citations');
    if (!result.available) throw new Error(result.reason);
    expect(result.asOf).toBe(AS_OF);
    expect(result.findings.map(({ message }) => message)).toEqual([...names, 'Slow server response for AI crawlers']);
    expect(result.findings.map(({ id }) => id)).toEqual(result.findings.map(({ message }) => addonCheckId(message)));
    expect(result.findings.slice(-2).map(({ urls }) => urls)).toEqual([18, 2]);
    expect(logged).toEqual([]);
  });
});

describe('ahrefs: the options', () => {
  const WHERE = "config: a.yml: 'addons.ahrefs'";
  const PROJECT = "config: a.yml: 'addons.ahrefs.project' must be a positive integer";

  it('take a project', () => {
    expect(ahrefs.parseOptions({ project: 1234567 }, WHERE)).toEqual({ project: 1234567 });
  });

  it.each<[unknown, string]>([
    [null, `${WHERE} must be a mapping`],
    [[], `${WHERE} must be a mapping`],
    [{ project: 1, 'api-key': 'SECRET' }, `${WHERE}: unknown key 'api-key'`],
    [{}, PROJECT],
    ...[0, -1, 1.5, '1234567', 1e21, NaN].map((project): [unknown, string] => [{ project }, PROJECT]),
  ])('refuse %j', (value, message) => {
    expect(() => ahrefs.parseOptions(value, WHERE)).toThrow(new Error(message));
  });
});

describe('ahrefs: a refusal', () => {
  it.each([
    [400, ''], [401, ': check AHREFS_API_KEY'], [403, ': the key, its plan or the project does not allow this'],
    [404, ': check the project id in the config file'], [429, ': too many requests, or no API units left'], [503, ''],
    [302, ''],
  ])('says what to do about a %i', async (status, hint) => {
    const { result, asked } = run(() => new Response(null, { status, headers: { location: 'https://evil.test/' } }));
    expect(await result).toEqual(unavailable(`${HOST} answered ${status}${hint}`));
    expect(asked).toHaveLength(1);
  });

  it.each<[string, string | undefined, string]>([
    ['no key', undefined, 'AHREFS_API_KEY is not set'], ['a key of spaces', '  ', 'AHREFS_API_KEY is not set'],
    ['a line break in the key', 'test-key\n-0000', 'AHREFS_API_KEY holds a character that a key cannot have'],
    ['a typographic quote in the key', 'test-key-“0000”', 'AHREFS_API_KEY holds a character that a key cannot have'],
    ['a NUL in the key', 'test-key\0-0000', 'AHREFS_API_KEY holds a character that a key cannot have'],
  ])('comes before any request with %s', async (_name, key, reason) => {
    const stub = stubDeps(() => Response.json(FIXTURE));
    expect(await ahrefs.run({ site: 'https://a.test/' }, { project: 1234567 }, stub.deps, () => key)).toEqual(unavailable(reason));
    expect(stub.asked).toEqual([]);
    expect(stub.logged).toEqual([]);
  });

  it('says that time ran out', async () => {
    const { result, timers } = run(() => new Promise<Response>(() => {}));
    await settle();
    timers[0]!.expire();
    expect(await result).toEqual(unavailable(`no answer from ${HOST} within 30 seconds`));
  });

  it('holds nothing of the key when the request fails with it', async () => {
    const thrown = new TypeError(`Bearer ${KEY}`, { cause: new Error(`authorization: Bearer ${KEY}`) });
    const { result, logged } = run(() => { throw thrown; });
    expect(piecesOf(KEY, [await result, logged])).toEqual([]);
  });
});

describe('ahrefs: the answer', () => {
  it.each<[string, unknown]>([
    ['no object', []], ['null', null], ['text', 'issues'], ['without issues', {}],
    ['issues that are a mapping', { issues: { 0: issue() } }], ['an error with status 200', { error: 'x' }],
  ])('is not understood: %s', async (_name, data) => {
    expect((await told(data)).result).toEqual(unavailable(`unexpected answer of ${HOST}: no list of issues`));
  });

  it('can have no issues', async () => {
    expect(await told({ issues: [] })).toEqual({ result: found(), logged: [] });
  });

  const UNREADABLE: Array<[string, unknown]> = [
    ['no object', 'x'], ['a list', []], ['no category', issue({ category: undefined })], ['a blank category', issue({ category: ' ' })],
    ['no name', issue({ name: undefined })], ['a blank name', issue({ name: ' ' })], ['a name of control characters', issue({ name: '\0\u202e' })],
    ['no count', issue({ crawled: undefined })], ['a count as text', issue({ crawled: '3' })], ['a part of a page', issue({ crawled: 1.5 })],
    ['a count below 0', issue({ crawled: -1 })], ['a count past what a number can hold', issue({ crawled: 1e300 })],
  ];
  it.each(UNREADABLE)('leaves out an entry it cannot read: %s', async (_name, entry) => {
    expect(await told({ issues: [entry, issue()] })).toEqual({
      result: found(finding()), logged: ['ahrefs: 1 of 2 issues could not be read and are left out'],
    });
    expect((await told({ issues: [entry] })).result).toEqual(unavailable(`unexpected answer of ${HOST}: no readable issue`));
  });

  // other categories are read by their name alone, so they do not show that the shape is known
  it('is not "nothing found" when only the issues of the category cannot be read', async () => {
    const issues = [issue({ category: 'Links' }), issue({ crawled: undefined, urls: 3 })];
    expect((await told({ issues })).result).toEqual(unavailable(`unexpected answer of ${HOST}: no readable issue`));
  });

  it('ignores other categories, whatever else they hold, and says when there is no other', async () => {
    const other = { category: 'Links' };
    expect(await told({ issues: [other, issue()] })).toEqual({ result: found(finding()), logged: [] });
    expect(await told({ issues: [other, other] })).toEqual({
      result: found(), logged: ['ahrefs: none of the 2 issues is in the category AI Discoverability'],
    });
  });

  it.each(['ai discoverability', ' AI  Discoverability '])('knows the category as %j', async (category) => {
    expect((await told({ issues: [issue({ category })] })).result).toEqual(found(finding()));
  });

  it('makes no finding of an issue without pages, and does not call the category missing', async () => {
    expect(await told({ issues: [issue({ crawled: 0 })] })).toEqual({ result: found(), logged: [] });
  });

  it.each([['Warning', 'Warning'], ['Notice', 'Notice'], ['Critical', null], [undefined, null], [{}, null]])(
    'takes the level %j as %j', async (importance, level) => {
      expect((await told({ issues: [issue({ importance })] })).result).toEqual(found(finding({ level })));
    },
  );

  it('keeps an issue it does not know, with even white space', async () => {
    expect((await told({ issues: [issue({ name: '  A NEW\n issue ' })] })).result)
      .toEqual(found(finding({ id: 'a new issue', message: 'A NEW issue' })));
  });
});

describe('ahrefs: a hostile answer', () => {
  it('keeps no control or direction character of a name, and cuts a long one', async () => {
    const name = `a\0b\u001b[31m\u202ec\u2066d\u200be\u2028::error::<b>|[x](y) @team ${'x'.repeat(5000)}`;
    const { result } = await told({ issues: [issue({ name })] });
    if (!result.available) throw new Error(result.reason);
    const [{ id, message }] = result.findings as [typeof result.findings[0]];
    expect(message).toMatch(/^a b \[31m c d e ::error::<b>\|\[x\]\(y\) @team x+…$/);
    expect(message.length).toBe(MESSAGE_CAP + 1);
    expect(id).toBe(addonCheckId(message));
  });

  it('is not read past the limit', async () => {
    const { result } = run(() => new Response(JSON.stringify({ issues: [issue({ name: 'x'.repeat(5 * 1024 * 1024) })] })));
    expect(await result).toEqual(unavailable(`the answer of ${HOST} is larger than 2 MB`));
    const many = run(() => Response.json({ issues: Array.from({ length: 100_000 }, () => issue()) }));
    expect(await many.result).toEqual(unavailable(`the answer of ${HOST} is larger than 2 MB`));
  });

  it.each<[string, string]>([
    ['deep nesting', `${'['.repeat(900_000)}${']'.repeat(900_000)}`],
    ['deep nesting in an entry', `{"issues":[${'{"category":'.repeat(100_000)}1${'}'.repeat(100_000)}]}`],
    ['100,000 entries', JSON.stringify({ issues: Array.from({ length: 100_000 }, () => ({ category: '' })) })],
    ['one name of white space', JSON.stringify({ issues: [issue({ name: ' '.repeat(1_900_000) })] })],
    ['a name with white space inside', JSON.stringify({ issues: [issue({ name: `a${' '.repeat(1_900_000)}b` })] })],
    ['a category of white space', JSON.stringify({ issues: [issue({ category: `a${' '.repeat(1_900_000)}b` })] })],
  ])('costs little time: %s', async (_name, body) => {
    const start = performance.now();
    const { result, logged } = run(() => new Response(body));
    expect(await result).toHaveProperty('available');
    expect(performance.now() - start).toBeLessThan(2000);
    expect(logged.join('').length).toBeLessThan(200);
  });
});

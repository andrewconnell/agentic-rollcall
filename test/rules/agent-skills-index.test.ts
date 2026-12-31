import { describe, expect, it } from 'vitest';
import { context, HUGE, judge, type Canned } from './context.ts';
import { CHECKS } from '../../src/rules/index.ts';

const AT = '/.well-known/agent-skills/index.json';
const OLD = '/.well-known/skills/index.json';
const URL_AT = `https://a.test${AT}`;
const OLD_AT = `https://a.test${OLD}`;
const DIGEST = `sha256:${'a1'.repeat(32)}`;
const SCHEMA = 'https://schemas.agentskills.io/discovery/0.2.0/schema.json';

const skill = (over: object = {}) => ({
  name: 'find-pages', type: 'skill-md', description: 'Reads the docs', url: 'find-pages/SKILL.md', digest: DIGEST, ...over,
});
const old = { name: 'find-pages', description: 'Reads the docs', files: ['SKILL.md'] };
const json = (value: unknown) => ({ body: JSON.stringify(value), type: 'application/json' });
const index = (skills: unknown[], over: object = {}) => json({ $schema: SCHEMA, skills, ...over });
const file = { body: '# Skill' };
const run = (files: Record<string, Canned>) => judge('agent-skills-index', files);
const found = (answer: Canned) => run({ [AT]: answer, '/.well-known/agent-skills/find-pages/SKILL.md': file });

describe('agent-skills-index', () => {
  it('passes a list of version 0.2.0 whose skills are there', async () => {
    await expect(found(index([skill()]))).resolves.toEqual({ status: 'pass', message: `${URL_AT} lists 1 skill` });
  });

  it('passes a list of version 0.1.0', async () => {
    await expect(run({ [AT]: json({ skills: [old, { ...old, name: 'b2' }] }) })).resolves.toEqual({
      status: 'pass', message: `${URL_AT} lists 2 skills`,
    });
  });

  it.each([
    ['an unknown $schema', index([skill()], { $schema: 'https://example.com/9' })],
    ['a byte order mark and a label of text/html', { body: `\uFEFF${json({ skills: [old] }).body}`, type: 'text/html' }],
    ['files beside a url without a type', index([skill({ type: undefined, files: ['SKILL.md'] })])],
    ['an upper case digest', index([skill({ digest: `sha256:${'A1'.repeat(32)}`, type: 'archive' })])],
    ['a name of 64 characters', index([skill({ name: 'a'.repeat(64) })])],
  ])('passes %s', async (_, answer) => {
    await expect(found(answer)).resolves.toMatchObject({ status: 'pass' });
  });

  const warning = (what: string) => ({ status: 'warn', message: `${URL_AT}: ${what}` });

  it('warns about an empty list', async () => {
    await expect(found(index([]))).resolves.toEqual(warning('the list is empty'));
  });

  it.each([
    [null, 'entry'],
    [skill({ name: undefined }), 'name'],
    [skill({ name: 'Read Docs' }), 'name'],
    [skill({ name: 'a--b' }), 'name'],
    [skill({ name: 'a'.repeat(65) }), 'name'],
    [skill({ description: ' ' }), 'description'],
    [skill({ url: undefined }), 'url'],
    [skill({ url: 7 }), 'url'],
    [skill({ type: 'other' }), 'type'],
    [skill({ digest: 'sha256:abc' }), 'digest'],
    [{ ...old, files: [] }, 'files'],
    [{ ...old, files: 'SKILL.md' }, 'files'],
  ])('warns about the skill %o', async (bad, field) => {
    await expect(found(index([old, bad, null]))).resolves.toEqual(warning(`skill 2 has no valid ${field}`));
  });

  it('warns about url entries without a $schema', async () => {
    await expect(found(json({ skills: [skill()] }))).resolves.toEqual(warning('it has no $schema'));
  });

  it('warns about a list in place of the object', async () => {
    await expect(run({ [AT]: json([old]) })).resolves.toEqual(warning('it is a JSON list, not an object'));
  });

  it.each([404, 410])('warns about a skill that answers %i', async (status) => {
    await expect(run({ [AT]: index([skill()]), '/.well-known/agent-skills/find-pages/SKILL.md': { status } }))
      .resolves.toEqual(warning(
        `https://a.test/.well-known/agent-skills/find-pages/SKILL.md answered ${status}`,
      ));
  });

  it.each([new Error('reset'), { status: 429 }, { status: 503 }, { status: 403 }])(
    'passes over a skill that answers %o', async (answer) => {
      await expect(run({ [AT]: index([skill()]), '/.well-known/agent-skills/find-pages/SKILL.md': answer }))
        .resolves.toMatchObject({ status: 'pass' });
    },
  );

  it('asks up to 3 skills with a url, also on another host, without their bodies', async () => {
    const skills = [
      old, skill({ url: 'http://[' }), skill({ url: 'data:,x' }), skill({ url: 'https://cdn.test/a.md' }),
      skill({ url: '/b.md' }), skill({ url: 'c.md' }), skill({ url: 'd.md' }),
    ];
    const { ctx, asked } = context({
      [AT]: index(skills), 'https://cdn.test/a.md': file, '/b.md': file,
      '/.well-known/agent-skills/c.md': file,
    });
    const check = CHECKS.get('agent-skills-index');
    if (check?.judges !== 'site') throw new Error('no check');
    await expect(check.run(ctx)).resolves.toMatchObject({ status: 'pass' });
    expect(asked).toEqual([
      URL_AT, 'https://cdn.test/a.md', 'https://a.test/b.md', 'https://a.test/.well-known/agent-skills/c.md',
    ]);
  });

  it('resolves a skill against the final address of the index', async () => {
    await expect(run({
      [AT]: { to: 'https://cdn.a.test/s/index.json' }, 'https://cdn.a.test/s/index.json': index([skill()]),
      'https://cdn.a.test/s/find-pages/SKILL.md': { status: 404 },
    })).resolves.toMatchObject({ status: 'warn', message: expect.stringContaining('https://cdn.a.test/s/find-pages') });
  });

  it('warns when only the older address has the list', async () => {
    await expect(run({ [OLD]: json({ skills: [old] }) })).resolves.toEqual({
      status: 'warn', message: `the index is only at ${OLD_AT}; ${URL_AT} answered 404`,
    });
  });

  it('does not ask the older address when the first has a list', async () => {
    await expect(run({ [AT]: json({ skills: [old] }), [OLD]: new Error('asked') })).resolves
      .toMatchObject({ status: 'pass' });
  });

  it.each([
    ['a shell', { body: '<!doctype html><title>a</title>', type: 'text/html' }],
    ['one JSON body', json({ ok: true })],
    ['a skills list of words that is no list', json({ skills: 'none' })],
    ['an empty JSON list', json([])],
    ['a list of other things', json([{ name: 'a' }, 'b', null])],
    ['not JSON', { body: '{' }],
    ['null', json(null)],
  ])('fails %s at every address', async (_, answer) => {
    await expect(run({ [AT]: answer, [OLD]: answer })).resolves.toEqual({
      status: 'fail',
      message: `no skills index: ${URL_AT} answered 200 without a list of skills; `
        + `${OLD_AT} answered 200 without a list of skills`,
    });
  });

  it('fails a site without the files', async () => {
    await expect(run({})).resolves.toEqual({
      status: 'fail', message: `no skills index: ${URL_AT} answered 404; ${OLD_AT} answered 404`,
    });
  });

  it.each([{ status: 503 }, { status: 429 }, new Error('reset'), HUGE])(
    'cannot judge %o at the first address without an older list', async (answer) => {
      await expect(run({ [AT]: answer })).rejects.toThrow(/503|429|reset|larger than 5 MB/);
      await expect(run({ [AT]: answer, [OLD]: { status: 500 } })).rejects.toThrow(/503|429|reset|larger than 5 MB/);
    },
  );

  it.each([
    [{ status: 503 }, `${URL_AT} answered 503`],
    [new Error('no answer within 20 seconds'), 'no answer within 20 seconds'],
    [HUGE, `${URL_AT} is larger than 5 MB`],
  ])('warns about an older list when the first address cannot be read', async (answer, why) => {
    await expect(run({ [AT]: answer, [OLD]: json({ skills: [old] }) })).resolves.toEqual({
      status: 'warn', message: `${URL_AT} could not be read (${why}); ${OLD_AT}, the older address, has a list`,
    });
  });

  it('cannot judge an older address that fails', async () => {
    await expect(run({ [OLD]: { status: 500 } })).rejects.toThrow(`${OLD_AT} answered 500`);
    await expect(run({ [OLD]: new Error('reset') })).rejects.toThrow('reset');
  });
});

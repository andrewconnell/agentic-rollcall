import { describe, expect, it } from 'vitest';
import { MISSING_PATH } from '../../src/own/check.ts';
import { HUGE, judge, SITE, type Answer, type Canned } from './context.ts';

const HOME = { body: '<!doctype html><title>a</title>', type: 'text/html' };
const run = (files: Record<string, Canned>) => judge('api-errors', { '/': HOME, ...files });
const served = (answer: Canned, server = '/v1') => run({
  '/openapi.json': { body: JSON.stringify({ openapi: '3.1.0', servers: [{ url: server }], paths: {} }) },
  [`${server === '/' ? '' : server}${MISSING_PATH}`]: answer,
});
const AT = `${SITE}v1${MISSING_PATH}`;
const problem = (value: unknown, over: Answer = {}): Answer => ({ status: 404, type: 'application/json', body: JSON.stringify(value), ...over });
const page = (over: Answer = {}): Answer => ({ ...HOME, status: 404, ...over });

describe('api-errors', () => {
  it.each<[string, Answer]>([
    ['problem details', problem({ title: 'Not found' }, { type: 'application/problem+json; charset=utf-8' })],
    ['a type and a title', problem({ type: 'about:blank', title: 'Not found' })],
    ['a status and a detail', problem({ status: 404, detail: 'No such address' })],
    ['a status of 401', problem({ title: 'Sign in', status: 401 }, { status: 401 })],
  ])('passes %s', async (_name, answer) => {
    await expect(served(answer)).resolves.toEqual({
      status: 'pass', message: `${AT} answered ${answer.status} with JSON problem details`,
    });
  });

  it.each<[string, Answer]>([
    ['answered 404 with JSON that is not problem details', problem({ error: 'not found' })],
    ['answered 404 with JSON that is not problem details', problem([1])],
    ['answered 404 without a body', { status: 404 }],
    ['answered 404 with text/plain, not JSON problem details', { status: 404, body: 'no' }],
    ['answered 404 with application/problem+json, but its body is not a JSON object', problem(null, { type: 'application/problem+json' })],
    ['answered 404 with no media type, not JSON problem details', { status: 404, type: '', body: 'no' }],
    ['answered 403 with an HTML page', page({ status: 403 })],
    ['answered 401 with an HTML page', page({ status: 401 })],
    ['answered 404 with bot protection: the header cf-mitigated: challenge', page({ headers: { 'cf-mitigated': 'challenge' } })],
    ['answered 200, although nothing is there', page({ status: 200 })],
    ['answered 200, although nothing is there', problem({ title: 'a', detail: 'b' }, { status: 200 })],
  ])('warns when it %s', async (why, answer) => {
    await expect(served(answer)).resolves.toEqual({ status: 'warn', message: `${AT} ${why}` });
  });

  it('fails an API that answers with an HTML page', async () => {
    await expect(served(page())).resolves.toEqual({ status: 'fail', message: `${AT} answered 404 with an HTML page` });
    await expect(served(page({ status: 400 }))).resolves.toHaveProperty('status', 'fail');
  });

  it('only warns when the page can be that of the website', async () => {
    await expect(served(page(), '/')).resolves.toEqual({
      status: 'warn',
      message: `${SITE.slice(0, -1)}${MISSING_PATH} answered 404 with an HTML page, which may be that of the website and not of the API`,
    });
  });

  it('skips a redirect, which is not followed', async () => {
    await expect(served({ to: '/login' })).resolves.toEqual({
      status: 'skip', message: `${AT} answered with a redirect, which is not followed`,
    });
  });

  it('gives no verdict on an API that fails, or on too large an answer', async () => {
    await expect(served({ status: 500 })).rejects.toThrow('answered 500');
    await expect(served({ ...HUGE, status: 404 })).rejects.toThrow('larger than 5 MB');
  });

  it('judges the API that a catalog lists', async () => {
    const catalog = (anchor: string) => ({ body: JSON.stringify({ linkset: [{ anchor, 'service-doc': [{ href: '/docs' }] }] }) });
    await expect(run({ '/.well-known/api-catalog': catalog('/api'), [`/api${MISSING_PATH}`]: page() }))
      .resolves.toHaveProperty('status', 'fail');
    await expect(run({ '/.well-known/api-catalog': catalog('https://api.a.test/') })).resolves.toEqual({
      status: 'skip', message: 'no address of the API may be asked: https://api.a.test is on another origin',
    });
  });

  it('skips a site without an API, or with one elsewhere', async () => {
    await expect(run({})).resolves.toEqual({ status: 'skip', message: 'no description of an API' });
    await expect(served({}, 'https://api.a.test')).resolves.toEqual({
      status: 'skip', message: 'no address of the API may be asked: https://api.a.test is on another origin',
    });
    await expect(served({}, '/checkout')).resolves.toEqual({
      status: 'skip',
      message: `no address of the API may be asked: of ${SITE}checkout, its address holds "checkout", and asking it could change something`,
    });
    await expect(served({}, 'http://localhost:3000')).resolves.toEqual({
      status: 'skip', message: `no address of the API may be asked: ${SITE}openapi.json names none that is public`,
    });
  });
});

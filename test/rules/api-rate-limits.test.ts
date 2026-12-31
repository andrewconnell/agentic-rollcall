import { describe, expect, it } from 'vitest';
import { MISSING_PATH } from '../../src/own/check.ts';
import { judge, SITE, type Canned } from './context.ts';

const HOME = { body: '<!doctype html><title>a</title>', type: 'text/html' };
const run = (files: Record<string, Canned>) => judge('api-rate-limits', { '/': HOME, ...files });
const DOCUMENT = { openapi: '3.1.0', paths: { '/a': { get: { responses: { '200': {} } } }, '/b': { post: {} } } };
const served = (a: Canned, missing: Canned = { status: 404 }) =>
  run({ '/openapi.json': { body: JSON.stringify(DOCUMENT) }, '/a': a, [MISSING_PATH]: missing });
const limits = (headers: Record<string, string>) => served({ headers });

describe('api-rate-limits', () => {
  it.each<[string, Record<string, string>]>([
    ['the draft with a policy', { RateLimit: '"default";a=50;w=30', 'RateLimit-Policy': '"default";q=100;w=60' }],
    ['the draft with r', { RateLimit: '"default";r=50;t=30', 'RateLimit-Policy': '"default";q=100;w=60' }],
    ['one header for both', { RateLimit: 'limit=100, remaining=50, reset=5' }],
    ['a policy that starts with its quota', { 'RateLimit-Policy': '100;w=60', 'RateLimit-Remaining': '3' }],
    ['three headers', { 'RateLimit-Limit': '100', 'RateLimit-Remaining': '50' }],
    ['X-RateLimit', { 'X-RateLimit-Limit': '100', 'X-RateLimit-Remaining': '50' }],
    ['X-Rate-Limit', { 'X-Rate-Limit-Limit': '100', 'X-Rate-Limit-Remaining': '50' }],
    ['X-RateLimit with the window first', { 'X-RateLimit-Minute-Limit': '100', 'X-RateLimit-Minute-Remaining': '50' }],
    ['X-RateLimit for a minute', { 'X-RateLimit-Limit-Minute': '100', 'X-RateLimit-Remaining-Minute': '50' }],
  ])('passes %s', async (_name, headers) => {
    await expect(limits(headers)).resolves.toEqual({
      status: 'pass', message: `${SITE}a states its quota and what remains of it`,
    });
  });

  it('takes the headers of an error', async () => {
    await expect(served({}, { status: 404, headers: { ratelimit: 'limit=1, remaining=1' } })).resolves
      .toHaveProperty('status', 'pass');
  });

  it.each<[string, Record<string, string>]>([
    ['its quota, but not what remains of it', { 'X-RateLimit-Limit': '100' }],
    ['its quota, but not what remains of it', { 'RateLimit-Policy': '"a";q=100;w=60' }],
    ['what remains of its quota, but not the quota', { RateLimit: '"a";r=5;t=30' }],
  ])('warns for a response that states only %s', async (what, headers) => {
    await expect(limits(headers)).resolves.toEqual({ status: 'warn', message: `${SITE}a states ${what}` });
  });

  it('fails when an operation works and no response states a limit', async () => {
    await expect(limits({ 'RateLimit-Policy': '"a";w=60', RateLimit: 'reset=5', 'Retry-After': '5' })).resolves.toEqual({
      status: 'fail', message: `none of the 2 responses of the API states a rate limit, such as that of ${SITE}a`,
    });
    await expect(served({}, { to: '/x' })).resolves.toMatchObject({
      status: 'fail', message: `the 1 response of the API states no rate limit: ${SITE}a`,
    });
  });

  it('warns when no operation worked', async () => {
    await expect(served({ status: 401 })).resolves.toEqual({
      status: 'warn', message: 'no response of the API states a rate limit, but no operation answered with success',
    });
  });

  it('finds no limit missing when an answer could not be read', async () => {
    await expect(served({}, new Error('reset'))).rejects.toThrow('reset');
    await expect(served({ status: 500 })).rejects.toThrow('/a answered 500');
    const paths = { '/a': DOCUMENT.paths['/a'], '/b': DOCUMENT.paths['/a'] };
    const two = (a: Canned) => run({
      '/openapi.json': { body: JSON.stringify({ ...DOCUMENT, paths }) }, '/a': a, '/b': { status: 429 },
    });
    await expect(two({})).rejects.toThrow('/b answered 429');
    await expect(two({ headers: { ratelimit: 'limit=1, remaining=1' } })).resolves.toHaveProperty('status', 'pass');
  });

  it('reads no limits off a redirect', async () => {
    await expect(served({ to: '/x' }, { to: '/x' })).resolves.toEqual({
      status: 'skip', message: `${SITE}a answered with a redirect, which is not followed`,
    });
    const alone = { openapi: '3.1.0', paths: {} };
    await expect(run({ '/openapi.json': { body: JSON.stringify(alone) }, [MISSING_PATH]: { to: '/x' } })).resolves
      .toMatchObject({ status: 'skip', message: expect.stringContaining('answered with a redirect') });
  });

  it('gives no verdict when nothing answered', async () => {
    await expect(served({ status: 429 }, { status: 500 })).rejects.toThrow('/a answered 429');
    await expect(served({ to: '/x' }, { status: 500 })).rejects.toThrow('answered 500');
  });

  it('skips a site without an API', async () => {
    await expect(run({})).resolves.toEqual({ status: 'skip', message: 'no description of an API' });
  });
});

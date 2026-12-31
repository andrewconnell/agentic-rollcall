import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned } from './context.ts';
import { judgeShell } from './shell.ts';
import { json } from './store.ts';

const TERMS = {
  x402Version: 1,
  accepts: [{ scheme: 'exact', network: 'base', payTo: '0x1', maxAmountRequired: '10' }],
};
const PAID = json(TERMS, { status: 402 });
const MPP = { status: 402, headers: { 'www-authenticate': 'Payment id="1"' } };
const X402 = { protocols: [{ x402: {} }] };
const operation = (method: string, info: unknown = X402) => ({
  [method]: { 'x-payment-info': info, responses: { 402: {} } },
});
const doc = (paths: unknown) => json({ openapi: '3.1.0', paths });
const DOC = `${SITE}openapi.json`;
const run = (files: Record<string, Canned>, pages?: string[]) => judge('x402', files, SITE, pages);
const NONE = { status: 'skip', message: 'no request asked for payment' };

const NEVER = 'no paid operation could be judged '
  + '(GET /orders was not asked: its address holds "order", and asking it could change something)';

describe('x402', () => {
  it('passes a page of the run that answers 402 with terms', async () => {
    await expect(run({ '/pro': PAID }, [SITE, `${SITE}pro`])).resolves.toEqual({
      status: 'pass', message: `${SITE}pro answers 402 with x402 payment terms`,
    });
  });

  it('passes a paid operation that answers 402, in version 2 too', async () => {
    const header = Buffer.from(JSON.stringify({ ...TERMS, x402Version: 2 })).toString('base64');
    await expect(run({
      '/openapi.json': doc({ '/reports': operation('get') }),
      '/reports': { status: 402, body: '{}', headers: { 'payment-required': header } },
    })).resolves.toEqual({ status: 'pass', message: `${SITE}reports answers 402 with x402 payment terms` });
  });

  it('passes x402 named for an operation that a GET cannot ask', async () => {
    await expect(run({ '/openapi.json': doc({ '/reports': operation('post') }) })).resolves.toEqual({
      status: 'pass',
      message: `${DOC} names x402 for POST /reports; no such operation could be asked with a GET`,
    });
  });

  it('warns about terms that lack a field', async () => {
    await expect(run({ '/': json({ x402Version: 1, accepts: [] }, { status: 402 }) })).resolves.toEqual({
      status: 'warn', message: `${SITE} answers 402 with x402 payment terms that are incomplete`,
    });
  });

  it.each([
    [{ body: 'ok' }, 200],
    [{ status: 402 }, 402],
  ])('warns about a named operation that gave no terms: %o', async (answer, status) => {
    await expect(run({ '/openapi.json': doc({ '/reports': operation('get') }), '/reports': answer })).resolves.toEqual({
      status: 'warn', message: `${DOC} names x402, but GET /reports answered ${status} without x402 terms`,
    });
  });

  it('warns about a 402 without known terms, such as the notice of a host', async () => {
    await expect(run({ '/': { status: 402, body: '<html>Payment required</html>', type: 'text/html' } })).resolves
      .toEqual({ status: 'warn', message: `${SITE} answers 402 without known payment terms` });
  });

  it.each([
    [{ '/': MPP }],
    [{ '/': MPP, '/openapi.json': doc({ '/r': operation('post', { protocols: ['mpp'] }) }) }],
  ])('skips a site that charges by MPP: %#', async (files) => {
    await expect(run(files)).resolves.toEqual({
      status: 'skip', message: `the site charges by MPP, not x402: ${SITE} asks for payment by MPP`,
    });
  });

  it('skips a document that states only MPP terms', async () => {
    const info = { intent: 'charge', method: 'm', amount: '1' };
    await expect(run({ '/openapi.json': doc({ '/r': operation('post', info) }) })).resolves.toEqual({
      status: 'skip', message: `the site charges by MPP, not x402: ${DOC} states MPP terms only`,
    });
  });

  it.each<Record<string, Canned>>([
    {},
    { '/openapi.json': doc({ '/r': { get: {} } }) },
    { '/': json({ ok: true }), '/openapi.json': json({ ok: true }) },
  ])('skips a site that asks for no payment: %#', async (files) => {
    await expect(run(files)).resolves.toEqual(NONE);
  });

  it('skips a site that answers its HTML shell for every address', async () => {
    await expect(judgeShell('x402', ['/openapi.json'])).resolves.toEqual(NONE);
  });

  it('cannot judge when the document cannot be read and nothing asked for payment', async () => {
    await expect(run({ '/openapi.json': { status: 503 } })).rejects.toThrow(`${DOC} answered 503`);
  });

  it('skips when the paid operations are ones it never asks', async () => {
    await expect(run({ '/openapi.json': doc({ '/orders': operation('get') }) })).resolves
      .toEqual({ status: 'skip', message: NEVER });
  });

  it('skips when the paid operations need a sign-in', async () => {
    const get = { ...operation('get').get, security: [{ key: [] }] };
    await expect(run({ '/openapi.json': doc({ '/r': { get } }), '/r': { status: 401 } })).resolves
      .toEqual({ status: 'skip', message: 'no paid operation could be judged (GET /r was not asked: it needs a sign-in)' });
  });

  it('is not kept from a verdict by an operation that it never asks', async () => {
    const declares = { get: { responses: { 402: {} } } };
    await expect(run({ '/openapi.json': doc({ '/image': operation('post'), '/orders': declares }) })).resolves.toMatchObject({
      status: 'pass', message: expect.stringContaining('names x402 for POST /image') as string,
    });
    await expect(run({ '/openapi.json': doc({ '/orders': operation('get'), '/image': operation('post') }) })).resolves.toMatchObject({
      status: 'pass', message: expect.stringContaining('names x402 for POST /image') as string,
    });
    await expect(run({ '/openapi.json': doc({ '/orders': declares }) })).resolves.toEqual({ status: 'skip', message: NEVER });
  });

  it('skips when the one operation that names x402 redirects', async () => {
    await expect(run({ '/openapi.json': doc({ '/r': operation('get') }), '/r': { to: '/cart/add?id=1' } })).resolves.toEqual({
      status: 'skip',
      message: 'no paid operation could be judged (GET /r was not judged: the operation redirects, and a redirect is not followed)',
    });
  });

  it('skips when the first operations redirect and the limit leaves out the rest', async () => {
    const names = [1, 2, 3, 4, 5, 6].map((i) => `/r${i}`);
    await expect(run({
      '/openapi.json': doc(Object.fromEntries(names.map((name) => [name, operation('get')]))),
      ...Object.fromEntries(names.map((name) => [name, { to: `${name}/` }])),
    })).resolves.toMatchObject({ status: 'skip', message: expect.stringContaining('GET /r1 was not judged') as string });
  });

  it('cannot judge when something else was not read, too', async () => {
    await expect(run({
      '/openapi.json': doc({ '/orders': operation('get'), '/r': operation('get') }), '/r': { status: 503 },
    })).rejects.toThrow(`${SITE}r answered 503`);
  });

  it('passes on a 402 even when the document cannot be read', async () => {
    await expect(run({ '/': PAID, '/openapi.json': { status: 503 } })).resolves.toMatchObject({ status: 'pass' });
  });
});

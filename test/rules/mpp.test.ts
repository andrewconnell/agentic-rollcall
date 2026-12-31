import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned } from './context.ts';
import { judgeShell } from './shell.ts';
import { json } from './store.ts';

const OFFER = { intent: 'charge', method: 'tempo', amount: '100' };
const operation = (info: unknown, responses: unknown = { 402: {} }) => ({ post: { 'x-payment-info': info, responses } });
const doc = (paths: unknown) => json({ openapi: '3.1.0', paths });
const DOC = `${SITE}openapi.json`;
const run = (files: Record<string, Canned>) => judge('mpp', files);
const MPP = { status: 402, headers: { 'www-authenticate': 'Payment id="1"' } };
const X402 = json({
  x402Version: 1, accepts: [{ scheme: 'exact', network: 'base', payTo: '0x1', amount: '10' }],
}, { status: 402 });
const NO_SIGN = { status: 'skip', message: 'no sign that the site charges for requests' };

describe('mpp', () => {
  it.each([
    ['offers', { offers: [OFFER] }],
    ['one flat offer', OFFER],
    ['a price with protocols', { price: { amount: '1' }, protocols: [{ x402: {} }, { mpp: { method: 'm', intent: 'i' } }] }],
  ])('passes %s', async (_name, info) => {
    await expect(run({ '/openapi.json': doc({ '/a': operation(info), '/b': operation(info) }) })).resolves.toEqual({
      status: 'pass', message: `${DOC} states MPP terms and a 402 for paid operations: 2, the first POST /a`,
    });
  });

  it.each([{}, { '4XX': {} }, { default: {} }])('warns about an offer without a 402 response: %o', async (responses) => {
    await expect(run({ '/openapi.json': doc({ '/a': operation(OFFER, responses) }) })).resolves.toEqual({
      status: 'warn', message: `${DOC}: POST /a has MPP terms but its responses declare no 402`,
    });
  });

  it('warns about offers of which none is complete', async () => {
    await expect(run({ '/openapi.json': doc({ '/a': operation({ offers: [{ intent: 'charge' }] }) }) })).resolves.toEqual({
      status: 'warn', message: `${DOC}: POST /a: an offer has no method`,
    });
  });

  it('warns a site that charges when the document cannot be read', async () => {
    await expect(run({ '/': MPP, '/openapi.json': { status: 403 } })).resolves.toEqual({
      status: 'warn', message: `${DOC} answered 403, so its MPP terms cannot be read, though the site charges`,
    });
  });

  it.each([
    [{}, 'answered 404'],
    [{ '/openapi.json': doc({ '/a': { get: {} } }) }, 'states no MPP terms'],
    [{ '/openapi.json': doc({ '/a': operation({ protocols: [{ x402: {} }] }) }) }, 'states no MPP terms'],
  ])('fails a site that asks by MPP without terms: %#', async (files, why) => {
    await expect(run({ '/': MPP, ...files })).resolves.toEqual({
      status: 'fail', message: `${SITE} asks for payment by MPP, but ${DOC} ${why}`,
    });
  });

  it.each<[string, Record<string, Canned>]>([
    ['an x402 answer and no document', { '/': X402 }],
    ['operations that name x402', { '/openapi.json': doc({ '/a': operation({ protocols: [{ x402: {} }] }) }) }],
    ['operations that name another protocol', { '/openapi.json': doc({ '/a': operation({ protocols: ['l402'] }) }) }],
  ])('skips a site that charges by another protocol: %s', async (_name, files) => {
    await expect(run(files)).resolves.toEqual({
      status: 'skip', message: 'the site charges, but shows no sign of charging by MPP',
    });
  });

  it.each([{ status: 403 }, { body: '{', type: 'application/json' }])(
    'skips a site that charges by x402 when its document cannot be read: %o', async (document) => {
      await expect(run({ '/': X402, '/openapi.json': document })).resolves.toEqual({
        status: 'skip', message: 'the site charges, but shows no sign of charging by MPP',
      });
    },
  );

  it.each([{ price: '0.01', network: 'base' }, { amount: '0.01', network: 'base' }])('skips a site that charges by x402 and prices without naming a protocol: %o', async (info) => {
    await expect(run({ '/': X402, '/openapi.json': doc({ '/a': operation(info) }) })).resolves.toEqual({
      status: 'skip', message: 'the site charges, but shows no sign of charging by MPP',
    });
  });

  it.each([{ offers: [] }, { protocols: ['mpp'] }, { intent: 'charge' }])(
    'warns a site that charges by x402 and names MPP terms that are short: %o', async (info) => {
      await expect(run({ '/': X402, '/openapi.json': doc({ '/a': operation(info) }) })).resolves
        .toMatchObject({ status: 'warn' });
    },
  );

  it('passes on terms beside an operation that is never asked', async () => {
    const paths = { '/orders': { get: { responses: { 402: {} } } }, '/a': operation(OFFER) };
    await expect(run({ '/openapi.json': doc(paths) })).resolves.toMatchObject({ status: 'pass' });
  });

  it('skips when the only paid operations are never asked', async () => {
    const paths = { '/orders': { get: { responses: { 402: {} } } } };
    await expect(run({ '/openapi.json': doc(paths) })).resolves.toEqual({
      status: 'skip',
      message: 'no paid operation could be judged (GET /orders was not asked: its address holds "order", and asking it could change something)',
    });
  });

  it('skips when the only paid operations need a sign-in', async () => {
    const paths = { '/r': { get: { responses: { 402: {} }, security: [{ key: [] }] } } };
    await expect(run({ '/openapi.json': doc(paths), '/r': MPP })).resolves.toEqual({
      status: 'skip', message: 'no paid operation could be judged (GET /r was not asked: it needs a sign-in)',
    });
  });

  it('fails on a 402 that asks by MPP, whatever is never asked', async () => {
    const paths = { '/orders': { get: { responses: { 402: {} } } } };
    await expect(run({ '/': MPP, '/openapi.json': doc(paths) })).resolves.toMatchObject({ status: 'fail' });
  });

  it.each<Record<string, Canned>>([
    {},
    { '/openapi.json': doc({ '/a': { get: { responses: { 402: {} } } } }) },
    { '/': { status: 402 } },
    { '/openapi.json': { status: 403 } },
    { '/': json({ ok: true }), '/openapi.json': json({ ok: true }) },
  ])('skips a site with no sign of charging: %#', async (files) => {
    await expect(run(files)).resolves.toEqual(NO_SIGN);
  });

  it('skips a site that answers its HTML shell for every address', async () => {
    await expect(judgeShell('mpp', ['/openapi.json'])).resolves.toEqual(NO_SIGN);
  });

  it('cannot judge when the document cannot be read', async () => {
    await expect(run({ '/': MPP, '/openapi.json': { status: 503 } })).rejects.toThrow(`${DOC} answered 503`);
  });
});

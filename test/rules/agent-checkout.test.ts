import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned } from './context.ts';
import { judgeShell } from './shell.ts';
import { BLOG, json, STORE } from './store.ts';
import { NO_STORE } from '../../src/own/commerce.ts';

const UCP = '/.well-known/ucp';
const ACP = '/.well-known/acp.json';
const CARD = '/.well-known/agent-card.json';
const OLD_CARD = '/.well-known/agent.json';
const DOC = '/openapi.json';
const profile = (...names: string[]) => json({
  ucp: { version: '2026-04-08', services: {}, capabilities: names.map((name) => ({ name })) },
});
const acp = (...services: string[]) => json({ protocol: { name: 'acp' }, capabilities: { services } });
const card = (params?: unknown) => json({
  name: 'Shop', capabilities: { extensions: [{ uri: 'https://ap2-protocol.org/v1', params }] },
});
const operation = (info: unknown) => json({
  openapi: '3.1.0', paths: { '/r': { post: { 'x-payment-info': info } } },
});
const PAID = json({
  x402Version: 1, accepts: [{ scheme: 'exact', network: 'base', payTo: '0x1', amount: '1' }],
}, { status: 402 });
const run = (files: Record<string, Canned>) => judge('agent-checkout', { '/': STORE, ...files });
const WARN = {
  status: 'warn',
  message: 'no public sign that an agent can pay: no UCP, ACP or AP2 checkout and no x402 or MPP terms',
};

describe('agent-checkout', () => {
  it.each<[Record<string, Canned>, string]>([
    [{ [UCP]: profile('dev.ucp.shopping.checkout') }, `${SITE}.well-known/ucp has a checkout capability`],
    [{ [ACP]: acp('checkout') }, `${SITE}.well-known/acp.json has a checkout service`],
    [{ [UCP]: profile('dev.ucp.common.payment.ap2_mandate') }, `${SITE}.well-known/ucp has the AP2 mandate capability`],
    [{ [CARD]: card() }, `${SITE}.well-known/agent-card.json declares AP2 for a merchant`],
    [{ [CARD]: card({ roles: ['Merchant'] }) }, `${SITE}.well-known/agent-card.json declares AP2 for a merchant`],
    [{ '/': PAID }, `${SITE} answers 402 with payment terms`],
    [{ '/': { status: 402, headers: { 'www-authenticate': 'Payment id="1"' } } }, `${SITE} answers 402 with payment terms`],
    [{ [DOC]: operation({ intent: 'i', method: 'm', amount: '1' }) }, `${SITE}openapi.json states payment terms for POST /r`],
    [{ [DOC]: operation({ protocols: ['x402'] }) }, `${SITE}openapi.json states payment terms for POST /r`],
  ])('passes one way to pay alone: %#', async (files, message) => {
    await expect(run(files)).resolves.toEqual({ status: 'pass', message });
  });

  it('names the first way', async () => {
    await expect(run({ [UCP]: profile('dev.ucp.shopping.checkout'), [ACP]: acp('checkout') })).resolves
      .toEqual({ status: 'pass', message: `${SITE}.well-known/ucp has a checkout capability` });
  });

  it.each<Record<string, Canned>>([
    {},
    { [UCP]: profile('dev.ucp.shopping.catalog') },
    { [ACP]: acp('orders') },
    { [CARD]: card({ roles: ['shopper'] }) },
    { [CARD]: card({ roles: 'merchant' }) },
    { [DOC]: operation({ offers: [] }) },
    { '/': { ...STORE, status: 200 }, [DOC]: operation({ protocols: ['l402'] }) },
  ])('warns, and never fails, a store with no way: %#', async (files) => {
    await expect(run(files)).resolves.toEqual(WARN);
  });

  it('skips a site with no way that is no store', async () => {
    await expect(run({ '/': BLOG })).resolves.toEqual({ status: 'skip', message: NO_STORE });
  });

  it('skips a site that answers its HTML shell for every address', async () => {
    await expect(judgeShell('agent-checkout', [UCP, ACP, CARD, OLD_CARD, DOC])).resolves
      .toEqual({ status: 'skip', message: NO_STORE });
  });

  it('skips a site that answers one JSON body for every address', async () => {
    const body = json({ ok: true });
    await expect(run({ '/': body, [UCP]: body, [ACP]: body, [CARD]: body, [OLD_CARD]: body, [DOC]: body }))
      .resolves.toEqual({ status: 'skip', message: NO_STORE });
  });

  it.each([UCP, ACP, CARD, DOC])('cannot judge when %s is not read and nothing else gives a way', async (path) => {
    await expect(run({ [path]: { status: 503 } })).rejects.toThrow(`https://a.test${path} answered 503`);
  });

  it('skips a store whose paid operations are ones it never asks', async () => {
    const paths = { '/orders': { get: { responses: { 402: {} } } } };
    await expect(run({ [DOC]: json({ openapi: '3.1.0', paths }) })).resolves.toEqual({
      status: 'skip',
      message: 'no paid operation could be judged (GET /orders was not asked: its address holds "order", and asking it could change something)',
    });
  });

  it('skips a store whose paid operations need a sign-in', async () => {
    const paths = { '/r': { get: { responses: { 402: {} }, security: [{ key: [] }] } } };
    await expect(run({ [DOC]: json({ openapi: '3.1.0', paths }), '/r': PAID })).resolves.toEqual({
      status: 'skip', message: 'no paid operation could be judged (GET /r was not asked: it needs a sign-in)',
    });
  });

  it('passes on terms beside an operation that is never asked', async () => {
    const paths = { '/orders': { get: { responses: { 402: {} } } }, '/r': { post: { 'x-payment-info': { protocols: ['x402'] } } } };
    await expect(run({ [DOC]: json({ openapi: '3.1.0', paths }) })).resolves.toMatchObject({ status: 'pass' });
  });

  it('passes on another source when one cannot be read', async () => {
    await expect(run({ [UCP]: { status: 503 }, [ACP]: acp('checkout') })).resolves.toMatchObject({ status: 'pass' });
  });
});

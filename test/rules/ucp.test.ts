import { describe, expect, it } from 'vitest';
import { judge, type Canned } from './context.ts';
import { judgeShell } from './shell.ts';
import { BLOG, json, SIGNS, STORE } from './store.ts';
import { NO_STORE } from '../../src/own/commerce.ts';

const PATH = '/.well-known/ucp';
const URL_ = `https://a.test${PATH}`;
const OLD = {   // 2026-01-11: capabilities are a list, a service is an object
  ucp: {
    version: '2026-01-11',
    services: { 'dev.ucp.shopping': { version: '2026-01-11', rest: { endpoint: 'https://a.test/ucp' } } },
    capabilities: [{ name: 'dev.ucp.shopping.checkout' }, { name: 'dev.ucp.shopping.order' }],
  },
};
const NEW = {   // 2026-04-08: both are objects keyed by name, a service is a list
  ucp: {
    version: '2026-04-08',
    services: { 'dev.ucp.shopping': [{ version: '2026-04-08', transport: 'rest' }] },
    capabilities: { 'dev.ucp.shopping.checkout': [{ version: '2026-04-08' }] },
  },
};
const run = (answer: Canned, home: Canned = STORE) => judge('ucp', { '/': home, [PATH]: answer });

describe('ucp', () => {
  it.each([[OLD, '2026-01-11', 2], [NEW, '2026-04-08', 1]] as const)('passes a profile %#', async (profile, version, count) => {
    await expect(run(json(profile), BLOG)).resolves.toEqual({
      status: 'pass', message: `${URL_} is a UCP ${version} profile; capabilities: ${count}`,
    });
  });

  it.each([
    ['ucp.version is not a date (YYYY-MM-DD)', { ucp: {} }],
    ['ucp.version is not a date (YYYY-MM-DD)', { ucp: { ...NEW.ucp, version: 1 } }],
    ['ucp.version is not a date (YYYY-MM-DD)', { ucp: { services: NEW.ucp.services } }],
    ['ucp.services is not an object with a service', { ucp: { ...NEW.ucp, services: {} } }],
    ['ucp.services is not an object with a service', { ucp: { ...NEW.ucp, services: ['dev.ucp.shopping'] } }],
    ['ucp.services is not an object with a service', { ucp: { version: '2026-04-08' } }],
  ])('warns that %s', async (fault, profile) => {
    await expect(run(json(profile), BLOG)).resolves.toEqual({ status: 'warn', message: `${URL_}: ${fault}` });
  });

  it.each([
    'https://www.a.test/.well-known/ucp',
    'http://a.test/.well-known/ucp',
    'https://a.test/.well-known/ucp/',
  ])('passes a redirect that stays at the address: %s', async (to) => {
    await expect(judge('ucp', { [PATH]: { to }, [to]: json(NEW) })).resolves.toMatchObject({ status: 'pass' });
  });

  it.each(['https://a.test/ucp.json', 'https://cdn.example.com/.well-known/ucp'])(
    'warns about a redirect to %s', async (to) => {
      await expect(judge('ucp', { [PATH]: { to }, [to]: json(NEW) })).resolves.toEqual({
        status: 'warn', message: `${URL_} redirects to ${to}, which the standard forbids`,
      });
    },
  );

  it('warns a store without the file, or with one JSON body for every address', async () => {
    for (const answer of [{ status: 404 }, json({ ok: true })]) {
      await expect(run(answer)).resolves.toMatchObject({ status: 'warn' });
    }
    await expect(run({ status: 404 })).resolves.toEqual({
      status: 'warn', message: `${URL_} answered 404, and the site is a store: ${SIGNS}`,
    });
  });

  it('fails a store with a file that is broken', async () => {
    await expect(run({ body: '{"ucp":}' })).resolves.toMatchObject({ status: 'fail' });
  });

  it('warns a store when something may be there', async () => {
    await expect(run({ status: 401 })).resolves.toMatchObject({ status: 'warn' });
  });

  it.each([{ status: 404 }, json({ ok: true })])('skips a site that is no store: %o', async (answer) => {
    await expect(run(answer, BLOG)).resolves.toEqual({ status: 'skip', message: NO_STORE });
  });

  it('skips a site that answers its HTML shell for every address', async () => {
    await expect(judgeShell('ucp', [PATH])).resolves.toEqual({ status: 'skip', message: NO_STORE });
  });

  it('cannot judge a busy server', async () => {
    await expect(run({ status: 503 })).rejects.toThrow(`${URL_} answered 503`);
  });
});

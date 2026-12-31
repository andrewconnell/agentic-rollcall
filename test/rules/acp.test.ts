import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned } from './context.ts';
import { judgeShell } from './shell.ts';
import { BLOG, json, SIGNS, STORE } from './store.ts';
import { MISSING_PATH } from '../../src/own/check.ts';
import { NO_STORE } from '../../src/own/commerce.ts';

const PATH = '/.well-known/acp.json';
const URL_ = `https://a.test${PATH}`;
const DOC = {
  protocol: { name: 'acp', version: '2026-04-17', supported_versions: ['2026-04-17'] },
  api_base_url: 'https://api.a.test/acp',
  transports: ['rest'],
  capabilities: { services: ['checkout', 'orders'] },
};
const run = (answer: Canned, home: Canned = STORE) => judge('acp', { '/': home, [PATH]: answer });

describe('acp', () => {
  it('passes a document with every required field, without asking about a store', async () => {
    await expect(judge('acp', { [PATH]: json(DOC) })).resolves.toEqual({
      status: 'pass', message: `${URL_} announces ACP 2026-04-17 with the services checkout, orders`,
    });
  });

  it('takes the name in any letter case, and transports that are objects', async () => {
    const found = await run(json({
      ...DOC, protocol: { ...DOC.protocol, name: 'ACP' }, transports: [{ type: 'mcp' }],
    }), BLOG);
    expect(found.status).toBe('pass');
  });

  it.each<[string, Record<string, unknown>]>([
    ['protocol.name is not "acp"', { protocol: { ...DOC.protocol, name: 'ucp' } }],
    ['protocol.name is not "acp"', { protocol: 'acp' }],
    ['protocol.name is not "acp"', { protocol: {} }],
    ['protocol.version is not a date (YYYY-MM-DD)', { protocol: { ...DOC.protocol, version: '1.0' } }],
    ['protocol.supported_versions is not a list with an entry', { protocol: { ...DOC.protocol, supported_versions: [] } }],
    ['api_base_url is not an http(s) URL', { api_base_url: '/acp' }],
    ['api_base_url is not an http(s) URL', { api_base_url: 'ftp://a.test/' }],
    ['api_base_url is not an http(s) URL', { api_base_url: undefined }],
    ['transports is not a list with an entry', { transports: 'rest' }],
    ['capabilities.services is not a list with an entry', { capabilities: { services: [] } }],
    ['capabilities.services is not a list with an entry', { capabilities: [] }],
  ])('warns that %s', async (fault, change) => {
    await expect(run(json({ ...DOC, ...change }), BLOG)).resolves.toEqual({
      status: 'warn', message: `${URL_}: ${fault}`,
    });
  });

  it('asks nothing of the API that the document names', async () => {
    const answer = await run(json({ ...DOC, api_base_url: 'https://a.test/api' }), { body: '', status: 500 });
    expect(answer.status).toBe('pass');
  });

  it('warns a store without the file, which need not support ACP', async () => {
    await expect(run({ status: 404 })).resolves.toEqual({
      status: 'warn', message: `${URL_} answered 404, and the site is a store: ${SIGNS}`,
    });
  });

  it('warns a store that answers one body for every address', async () => {
    for (const answer of [json({ ok: true }), { body: 'ok' }]) await expect(run(answer)).resolves.toMatchObject({ status: 'warn' });
  });

  it('warns a store that refuses the address', async () => {
    await expect(run({ status: 403 })).resolves.toEqual({
      status: 'warn', message: `${URL_} answered 403, and the site is a store: ${SIGNS}`,
    });
  });

  it('fails a store with a file that is broken', async () => {
    await expect(run({ body: '{', type: 'application/json' })).resolves.toEqual({
      status: 'fail', message: `${URL_} is not valid JSON, and the site is a store: ${SIGNS}`,
    });
  });

  it.each<[string, Canned, Canned]>([
    ['is a template', { body: '{{ title }} not found' }, { status: 404 }],
    ['is what a missing page gives', { body: '{error}' }, { body: '{error}', status: 404 }],
    ['is like what every address gives', { body: '{no acp.json}' }, { body: '{no such page}' }],
    ['cannot be held against a missing page', { body: '{error}' }, { status: 503 }],
  ])('warns a store whose text at the address %s', async (_name, answer, missing) => {
    await expect(judge('acp', { '/': STORE, [PATH]: answer, [MISSING_PATH]: missing })).resolves.toMatchObject({ status: 'warn' });
  });

  it.each([{ status: 404 }, { status: 403 }, json({ ok: true })])('skips a site that is no store: %o', async (answer) => {
    await expect(run(answer, BLOG)).resolves.toEqual({ status: 'skip', message: NO_STORE });
  });

  it('skips a site that answers its HTML shell for every address', async () => {
    await expect(judgeShell('acp', [PATH])).resolves.toEqual({ status: 'skip', message: NO_STORE });
  });

  it('cannot judge a busy server', async () => {
    await expect(run({ status: 503 })).rejects.toThrow(`${SITE}.well-known/acp.json answered 503`);
  });
});

import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned, type World } from './context.ts';
import { current, html, json, POPPY, poppyWith } from './mcp.ts';
import { api, gated, metadata, oauth2, RESOURCE, resource, SERVER } from './oauth.ts';

const run = (files: Record<string, Canned>, world: World = {}) => judge('auth-md', { '/': html('Hi'), ...files }, undefined, undefined, world);
const AT = `${SITE}auth.md`;
const file = (body: string) => ({ body, type: 'text/markdown' });
const REGISTER = file('# auth.md\nHow to register an agent.');
const agentAuth = (skill?: unknown) => ({ [SERVER]: metadata('https://a.test', { agent_auth: { skill } }) });

describe('auth-md', () => {
  it.each(['Register here', 'Registration', 'SIGN UP', 'signup', 'agent_auth', 'Get an API key', 'access tokens', 'Claim it'])(
    'passes a file that says "%s"', async (text) => {
      await expect(run({ '/auth.md': file(text) })).resolves
        .toEqual({ status: 'pass', message: `${AT} tells an agent how to register, without agent_auth in OAuth metadata` });
    });

  it('says when agent_auth metadata goes with it, or could not be read', async () => {
    await expect(run({ '/auth.md': REGISTER, ...agentAuth(AT) })).resolves
      .toEqual({ status: 'pass', message: `${AT} tells an agent how to register, with agent_auth in OAuth metadata` });
    await expect(run({ '/auth.md': REGISTER, [SERVER]: { status: 503 } })).resolves
      .toEqual({ status: 'pass', message: `${AT} tells an agent how to register; the OAuth metadata could not be read` });
  });

  it('takes the file that the metadata names', async () => {
    await expect(run({ '/docs/agents.md': REGISTER, ...agentAuth('/docs/agents.md') })).resolves.toMatchObject({
      status: 'pass', message: `${SITE}docs/agents.md tells an agent how to register, with agent_auth in OAuth metadata`,
    });
  });

  it('warns about a file that says nothing of it', async () => {
    await expect(run({ '/auth.md': file('Disclaimer: we have proclaimed nothing.') })).resolves
      .toEqual({ status: 'warn', message: `${AT} says nothing about how to register, without agent_auth in OAuth metadata` });
  });

  it.each<[string, Record<string, Canned>, string]>([
    ['an MCP server that asks for sign-in', gated('Basic'), `${SITE}mcp asks for sign-in`],
    ['a security scheme of the API', { '/openapi.json': api({ k: { type: 'apiKey' } }) }, `${SITE}openapi.json describes the sign-in "k"`],
    ['OAuth metadata', { [SERVER]: metadata('https://a.test') }, `https://a.test${SERVER} is OAuth metadata`],
    ['a protected-resource document', { [RESOURCE]: resource(SITE) }, `https://a.test${RESOURCE} is a protected-resource document`],
    ['agent_auth that names a file that is not there', agentAuth('/x.md'), `https://a.test${SERVER} is OAuth metadata`],
    ['agent_auth without a file', agentAuth(5), `https://a.test${SERVER} is OAuth metadata`],
  ])('fails without the file on a site with %s', async (_, files, sign) => {
    await expect(run(files)).resolves.toEqual({ status: 'fail', message: `${AT} answered 404, but callers sign in: ${sign}` });
  });

  it.each(['/login', '/user/sign-in', 'https://app.a.test/signup', '/log_in/', '/sign-up.html'])(
    'only warns when a link of the home page to %s is the one sign of accounts', async (href) => {
      await expect(run({ '/': html(`<a href="${href}">Go</a>`) })).resolves
        .toEqual({ status: 'warn', message: `${AT} answered 404, but the home page links to ${new URL(href, SITE).href}` });
    });

  it('skips a site without a sign of accounts, also one with one answer for every address', async () => {
    const none = { status: 'skip', message: 'the site shows no sign of accounts or sign-in, and has no auth.md' };
    const sites: Array<Record<string, Canned>> = [
      {}, { '/': html('<a href="/wp-login.php">Admin</a><a href="https://idp.test/login">x</a><a href="/register">Race</a>') },
      { [POPPY]: poppyWith('/mcp'), '/mcp': current() }, { '/openapi.json': api({}) },
    ];
    for (const files of sites) await expect(run(files)).resolves.toEqual(none);
    for (const rest of [html('Hi'), json({ ok: true }), { body: 'OK, please register' }]) await expect(run({}, { rest })).resolves.toEqual(none);
  });

  it('skips a file that was not asked or that is refused', async () => {
    await expect(run(agentAuth('https://other.test/auth.md'))).resolves
      .toEqual({ status: 'skip', message: 'https://other.test/auth.md was not asked: it is not on the site' });
    await expect(run({ ...agentAuth(), '/auth.md': { status: 403 } })).resolves.toEqual({ status: 'skip', message: `${AT} answered 403` });
  });

  it('does not fail a site whose file is behind a redirect that was not followed', async () => {
    await expect(run({ ...gated('Bearer'), '/auth.md': { to: '/agents' } })).resolves
      .toEqual({ status: 'skip', message: `${AT} redirects to ${SITE}agents, which was not followed` });
    await expect(run({ '/auth.md': { to: '/docs/register/auth.md' }, '/docs/register/auth.md': REGISTER })).resolves.toHaveProperty('status', 'pass');
  });

  it('gives no verdict when something could not be read', async () => {
    await expect(run({ '/auth.md': { status: 503 } })).rejects.toThrow('503');
    await expect(run({ [SERVER]: { status: 503 } })).rejects.toThrow('503');
    await expect(run({ [POPPY]: { status: 500 }, '/openapi.json': api({ o: oauth2(SITE) }) })).rejects.toThrow('500');
  });
});

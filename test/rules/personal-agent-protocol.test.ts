import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned } from './context.ts';

const AT = `${SITE}.well-known/poppy.json`;
const json = (value: unknown) => ({ body: JSON.stringify(value), type: 'application/json' });
const FILE = {
  protocol_version: '1.0', extra: 1,
  organization: { name: 'A', domain: 'A.test' },
  apis: [{ type: 'openapi', url: 'https://api.a.test/openapi.json' }],
};
const verdict = (value: unknown, site = SITE) =>
  judge('personal-agent-protocol', { [`${site}.well-known/poppy.json`]: json(value) }, site);

describe('personal-agent-protocol', () => {
  it('passes a file without fault', async () => {
    await expect(verdict(FILE)).resolves.toEqual({ status: 'pass', message: `${AT} is a complete discovery file` });
    await expect(verdict({ ...FILE, apis: undefined, agent: { protocols: [{ type: 'a2a', endpoint: 'https://a.test/a' }] } }))
      .resolves.toHaveProperty('status', 'pass');
    await expect(verdict({ ...FILE, apis: undefined, web: {} })).resolves.toHaveProperty('status', 'pass');
  });

  it.each([
    ['protocol_version', { protocol_version: '1' }, 'protocol_version is not of the form major.minor'],
    ['name', { organization: { domain: 'a.test' } }, 'no organization.name'],
    ['organization', { organization: undefined }, 'no organization.name; organization.domain is not a.test'],
    ['domain', { organization: { name: 'A', domain: 'b.test' } }, 'organization.domain is not a.test'],
    ['ways in', { apis: undefined }, 'none of agent, apis and web'],
    ['https', { web: { browser_session_endpoint: 'http://a.test/s' } }, 'http://a.test/s is not https'],
    ['https in tasks', { tasks: { endpoint: '/tasks' } }, '/tasks is not https'],
    ['https in agent', { agent: { protocols: [{ url: 'http://a.test/x' }] } }, 'http://a.test/x is not https'],
  ])('warns of a fault in %s', async (_, over, why) => {
    await expect(verdict({ ...FILE, ...over })).resolves.toEqual({ status: 'warn', message: `${AT}: ${why}` });
  });

  it('names the first three faults', async () => {
    await expect(verdict({ organization: {} })).resolves.toEqual({
      status: 'warn',
      message: `${AT}: protocol_version is not of the form major.minor; no organization.name; `
        + 'organization.domain is not a.test; 1 more',
    });
  });

  it('wants the file at its own address, and a domain with the port', async () => {
    await expect(judge('personal-agent-protocol', {
      '/.well-known/poppy.json': { to: '/p.json' }, '/p.json': json(FILE),
    })).resolves.toEqual({ status: 'warn', message: `${AT}: it redirects to ${SITE}p.json` });
    await expect(verdict({ ...FILE, organization: { name: 'A', domain: 'a.test:8443' } }, 'https://a.test:8443/'))
      .resolves.toHaveProperty('status', 'pass');
  });

  it('takes http on a local site', async () => {
    await expect(verdict({
      ...FILE, organization: { name: 'A', domain: 'localhost:3000' }, apis: [{ type: 'mcp', url: 'http://localhost:3000/mcp' }],
    }, 'http://localhost:3000/')).resolves.toHaveProperty('status', 'pass');
  });

  it.each([
    ['nothing', undefined],
    ['one JSON body for every address', json({ ok: true })],
    ['one shell for every address', { body: '<!doctype html><p>app</p>', type: 'text/html' }],
  ])('fails %s', async (_, answer) => {
    const files: Record<string, Canned> = answer === undefined ? {} : { '/.well-known/poppy.json': answer };
    const finding = await judge('personal-agent-protocol', files);
    expect(finding.status).toBe('fail');
    expect(finding.message).toContain(`no discovery file: ${AT}`);
  });
});

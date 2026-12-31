import { describe, expect, it } from 'vitest';
import { judge } from './context.ts';
import type { DnsRecord } from '../../src/types.ts';

type Zone = Record<string, DnsRecord[] | Error>;
const svcb = (target: string, priority = 1): DnsRecord => ({ type: 'SVCB', priority, target });
const txt = (text: string): DnsRecord => ({ type: 'TXT', text });
const PASSES: Zone = { 'HTTPS cloudflare.com': [{ type: 'HTTPS', priority: 1, target: '' }] };
const verdict = (dns: Zone, hosts = ['a.test']) => judge('dns-aid', {}, undefined, undefined, { dns, hosts });
const found = (at: string) => ({ status: 'pass', message: `found records for ${at}` });

describe('dns-aid', () => {
  it.each([
    ['SVCB _index._agents.a.test', svcb('agents.a.test')],
    ['TXT _agents.a.test', txt('v=1; proto=mcp')],
    ['SVCB _mcp._agents.a.test', svcb('mcp.a.test')],
    ['TXT _a2a._agents.a.test', txt('well-known=agent-card.json')],
  ])('passes a record at %s', async (key, record) => {
    const [type, name] = key.split(' ');
    await expect(verdict({ [key]: [record] })).resolves.toEqual(found(`a.test (${type} at ${name})`));
  });

  it('looks without www too', async () => {
    await expect(verdict({ 'SVCB _agents.a.test': [svcb('agents.a.test')] }, ['www.a.test']))
      .resolves.toEqual(found('www.a.test (SVCB at _agents.a.test)'));
  });

  it('warns when only some hosts have a record, and reads 5 of them', async () => {
    const zone = { ...PASSES, 'SVCB _agents.a.test': [svcb('x.a.test')] };
    await expect(verdict(zone, ['a.test', 'b.test'])).resolves.toEqual({
      status: 'warn',
      message: 'found records for a.test (SVCB at _agents.a.test); no record under _agents for b.test',
    });
    const five = ['1', '2', '3', '4', '5'].map((each) => `h${each}.a.test`);
    const all = Object.fromEntries(five.map((host) => [`SVCB _agents.${host}`, [svcb('x.a.test')]]));
    await expect(verdict(all, [...five, 'b.test'])).resolves.toHaveProperty('status', 'pass');
  });

  it.each([
    ['agents._tcp.a.test', svcb('agents._tcp.a.test')],
    ['the record\'s own name', svcb('')],
  ])('warns of an index record whose target is %s', async (_, record) => {
    await expect(verdict({ 'SVCB _index._agents.a.test': [record] })).resolves.toEqual({
      status: 'warn',
      message: 'found records for a.test (SVCB at _index._agents.a.test); the index record\'s target has a label that '
        + 'starts with _, which no certificate covers: a.test',
    });
  });

  it('passes an index record with one target that a certificate covers, or none at all', async () => {
    await expect(verdict({ 'SVCB _index._agents.a.test': [svcb('_x.a.test'), svcb('x.a.test')] }))
      .resolves.toHaveProperty('status', 'pass');
    await expect(verdict({ 'SVCB _index._agents.a.test': [svcb('', 0)] })).resolves.toHaveProperty('status', 'pass');
  });

  it('passes an index that is a TXT record', async () => {
    await expect(verdict({ 'TXT _index._agents.a.test': [txt('path=/agents')] }))
      .resolves.toHaveProperty('status', 'pass');
  });

  it.each([
    ['no record', {}],
    ['a TXT record without an agent key', { 'TXT _agents.a.test': [txt('v=spf1 -all'), txt('proto=')] }],
    ['a wildcard TXT record', {
      'TXT _index._agents.a.test': [txt('v=spf1 -all')], 'TXT _rollcall-none.a.test': [txt('v=spf1 -all')],
    }],
    ['a wildcard SVCB record', {
      'SVCB _index._agents.a.test': [svcb('x.a.test')], 'SVCB _agents.a.test': [svcb('x.a.test')],
      'SVCB _mcp._agents.a.test': [svcb('x.a.test')], 'SVCB _a2a._agents.a.test': [svcb('x.a.test')],
      'SVCB _rollcall-none.a.test': [svcb('x.a.test')],
    }],
  ])('fails %s', async (_, zone) => {
    await expect(verdict({ ...PASSES, ...zone as Zone })).resolves.toEqual({
      status: 'fail',
      message: 'no record under _agents for a.test (asked for SVCB and TXT records at _index._agents, _agents, '
        + '_mcp._agents and _a2a._agents)',
    });
  });

  it('keeps a record beside a wildcard of another value', async () => {
    await expect(verdict({
      'SVCB _agents.a.test': [svcb('x.a.test')], 'SVCB _rollcall-none.a.test': [svcb('y.a.test')],
    })).resolves.toHaveProperty('status', 'pass');
  });

  it('gives no verdict when the resolver passes on no such records', async () => {
    const why = 'the resolver of this machine passes on no SVCB or HTTPS records, so the records of a.test cannot be judged';
    await expect(verdict({})).rejects.toThrow(why);
    await expect(verdict({ 'SVCB _agents.a.test': [svcb('x.a.test')] }, ['a.test', 'b.test']))
      .rejects.toThrow('the records of b.test');
  });

  it.each(['SVCB _index._agents.a.test', 'TXT _a2a._agents.a.test', 'HTTPS cloudflare.com'])(
    'gives no verdict when the lookup of %s fails', async (key) => {
      await expect(verdict({ ...PASSES, [key]: new Error('no DNS answer') })).rejects.toThrow('no DNS answer');
    });
});

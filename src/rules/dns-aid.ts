// DNS answers "nothing here" both for a name without records and, from some
// resolvers, for every record type they do not know. A record that is known to
// exist tells the two apart.
import { cut, type Check, type SiteContext } from '../own/check.ts';
import type { DnsRecord, DnsType } from '../types.ts';

const HOSTS = 5;       // of the configured ones, read
const LABELS = ['_index._agents', '_agents', '_mcp._agents', '_a2a._agents'];
const TYPES = ['SVCB', 'TXT'] as const;
const CONTROL = 'cloudflare.com';                 // has an HTTPS record
const NO_SUCH_HOST = '_rollcall-none';
// the keys that make a TXT record one about agents: SPF records and others are not
const KEY = /^(proto|path|well-known|alpn|port|desc-ref)=./i;

const counts = (record: DnsRecord): boolean =>
  record.type !== 'TXT' || record.text.split(/[\s;]+/).some((part) => KEY.test(part));

const valueOf = (record: DnsRecord): string =>
  record.type === 'TXT' ? record.text : `${record.priority} ${record.target}`;

interface Found { name: string; type: DnsType; records: DnsRecord[] }

// the first records under _agents of a host that are its own
async function recordsOf(ctx: SiteContext, host: string): Promise<Found | null> {
  const bare = host.replace(/^www\./, '');
  for (const domain of bare === host ? [host] : [host, bare]) {
    for (const label of LABELS) {
      for (const type of TYPES) {
        const name = `${label}.${domain}`;
        const answered = (await ctx.lookup(name, type)).filter(counts);
        if (answered.length === 0) continue;
        // a wildcard answers an address that nobody set up with the same
        const wildcard = new Set((await ctx.lookup(`${NO_SUCH_HOST}.${domain}`, type)).map(valueOf));
        const records = answered.filter((record) => !wildcard.has(valueOf(record)));
        if (records.length > 0) return { name, type, records };
      }
    }
  }
  return null;
}

// true for an index whose every record leads to a name that no certificate can hold
function uncertified({ name, records }: Found): boolean {
  if (!name.startsWith('_index.')) return false;
  return records.every((record) => {
    if (record.type !== 'SVCB') return false;
    // an empty target stands for the record's own name, and in an alias for no service
    if (record.target === '' && record.priority === 0) return false;
    return (record.target === '' ? name : record.target).split('.').some((label) => label.startsWith('_'));
  });
}

export const dnsAid: Check = {
  rule: 'dns-aid',
  judges: 'site',
  async run(ctx) {
    const hosts = [...new Set(ctx.dns)].slice(0, HOSTS);
    const results = await Promise.all(hosts.map(async (host) => ({ host, found: await recordsOf(ctx, host) })));
    const found = results.flatMap((result) => (result.found === null ? [] : [{ host: result.host, ...result.found }]));
    const missing = results.filter((result) => result.found === null).map(({ host }) => host);
    const has = `found records for ${found.map(({ host, type, name }) => `${host} (${type} at ${name})`).join(', ')}`;

    if (missing.length > 0) {
      // Seen on a real build machine: its resolver answered "no error, no
      // records" for every SVCB and HTTPS question, also for names that have
      // such records. There, an absent record says nothing about the site.
      if ((await ctx.lookup(CONTROL, 'HTTPS')).length === 0) {
        throw new Error('the resolver of this machine passes on no SVCB or HTTPS records, '
          + `so the records of ${missing.join(', ')} cannot be judged`);
      }
      return found.length === 0
        ? {
          status: 'fail',
          message: `no record under _agents for ${missing.join(', ')} (asked for SVCB and TXT records at `
            + `${LABELS.slice(0, -1).join(', ')} and ${LABELS.at(-1)!})`,
        }
        : { status: 'warn', message: `${has}; no record under _agents for ${missing.join(', ')}` };
    }
    const bad = found.filter(uncertified);
    if (bad.length === 0) return { status: 'pass', message: has };
    return {
      status: 'warn',
      message: `${has}; the index record's target has a label that starts with _, which no certificate covers: `
        + bad.map(({ host }) => cut(host)).join(', '),
    };
  },
};

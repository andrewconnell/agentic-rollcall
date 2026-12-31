import { cut, worstOf, type Check, type Finding, type SiteContext } from '../own/check.ts';
import { lacksMembers, sameAddress, serverMetadata, signIn, skipOf, wrongAddresses, type Issuer } from '../own/oauth.ts';

type Server = Pick<Issuer, 'issuer' | 'guessed'> & { named: boolean };

// The site itself, and the servers of its own that it names. The site may be no server at all.
function serversOf(site: string, issuers: Issuer[]): Server[] {
  const own = issuers.filter((issuer) => issuer.own);
  const itself = own.find(({ issuer }) => sameAddress(issuer, site));
  const others = own.filter((issuer) => issuer !== itself);
  return [{ issuer: site, guessed: itself?.guessed ?? false, named: itself !== undefined }, ...others.map((each) => ({ ...each, named: true }))];
}

async function judged(ctx: SiteContext, server: Server, other: () => Promise<boolean>): Promise<Finding> {
  const { issuer, guessed, named } = server;
  const found = await serverMetadata(ctx, issuer);
  const at = cut(issuer);
  if ('none' in found) {
    if (!named) return { status: 'skip', message: '' };
    if (!found.sure) return { status: 'skip', message: `no metadata could be judged: ${found.none}` };
    if (guessed) return { status: 'warn', message: `no metadata at ${at}, where the OpenAPI document has an OAuth endpoint: ${found.none}` };
    return { status: await other() ? 'warn' : 'fail', message: `no metadata of ${at}: ${found.none}` };
  }
  const lacks = lacksMembers(found);
  const faults = [...(lacks.length === 0 ? [] : [`lacks ${lacks.join(', ')}`]), ...wrongAddresses(ctx, server, found)];
  return faults.length === 0 ? { status: 'pass', message: `${cut(found.url)} is complete metadata of ${at}` }
    : { status: 'warn', message: `${cut(found.url)} ${faults.join('; ')}` };
}

export const oauthServerMetadata: Check = {
  rule: 'oauth-server-metadata',
  judges: 'site',
  async run(ctx) {
    const survey = await signIn(ctx);
    const { issuers, failed } = survey;
    const servers = serversOf(new URL(ctx.site).origin, issuers);
    const other = async (): Promise<boolean> => (await Promise.all(servers.map(async ({ issuer }) =>
      'value' in await serverMetadata(ctx, issuer)))).includes(true);
    const all = servers.map((server) => judged(ctx, server, other));
    const worst = (await worstOf(all))!;       // the site itself is always one of them
    if (worst.status === 'fail' || worst.status === 'skip') {
      // both say that something is absent
      if (failed !== null) throw failed.error;
    }
    if (worst.status !== 'skip') return worst;
    const held = (await Promise.all(all)).find(({ message }) => message !== '');
    return held ?? skipOf(survey, 'the site serves no OAuth metadata and names no authorization server of its own');
  },
};

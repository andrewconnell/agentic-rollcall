import { cut, worstOf, type Check, type Failed, type Finding, type SiteContext } from '../own/check.ts';
import {
  grantNames, hasS256, hasScopes, lacksEndpoints, neededEndpoints, needsS256, serverMetadata, signIn, skipOf, wrongAddresses, type Issuer,
} from '../own/oauth.ts';

function grantsIn(value: Record<string, unknown>): string {
  const names = grantNames(value);
  if (names === null) return 'the grant types that hold when none is listed';
  if (names.length === 0) return 'an empty list of grant types';
  return `the grant ${names.length === 1 ? 'type' : 'types'} ${cut(names.join(', '))}`;
}

async function judged(ctx: SiteContext, server: Issuer, scoped: boolean, failed: Failed): Promise<Finding> {
  const found = await serverMetadata(ctx, server.issuer);
  if ('none' in found) {
    // an endpoint shows where a server answers, and not what its issuer is
    if (!found.sure || server.guessed) return { status: 'skip', message: `no authorization server could be judged: ${found.none}` };
    if (failed !== null) throw failed.error;
    return { status: 'fail', message: `no metadata of ${cut(server.issuer)}, which ${cut(server.from)} names: ${found.none}` };
  }
  const { url, value } = found;
  const at = cut(url);
  const lacks = lacksEndpoints(value);
  if (lacks.length > 0) return { status: server.guessed ? 'warn' : 'fail', message: `${at} lacks ${lacks.join(', ')}` };
  const faults = [
    ...wrongAddresses(ctx, server, found),
    ...(needsS256(value) && !hasS256(value) ? ['does not say that it takes S256'] : []),
    ...(scoped || hasScopes(value) ? [] : ['lists no scopes']),
  ];
  if (faults.length === 0) {
    const has = [...neededEndpoints(value), ...(needsS256(value) ? ['S256'] : [])].join(', ');
    return { status: 'pass', message: `${at} has ${has} and scopes, for ${grantsIn(value)}` };
  }
  return { status: 'warn', message: `${at} ${faults.join('; ')}` };
}

export const oauthChainComplete: Check = {
  rule: 'oauth-chain-complete',
  judges: 'site',
  async run(ctx) {
    const survey = await signIn(ctx);
    const { documents, issuers, failed } = survey;
    const scoped = documents.some(({ value }) => hasScopes(value));
    const worst = await worstOf(issuers.map((server) => judged(ctx, server, scoped, failed)));
    if (worst !== undefined && worst.status !== 'skip') return worst;
    if (failed !== null) throw failed.error;
    return worst ?? skipOf(survey, 'the site names no authorization server that may be asked');
  },
};

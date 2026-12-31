import { cut, worstOf, type Check, type Failed, type Finding, type SiteContext } from '../own/check.ts';
import {
  hasScopes, lacksEndpoints, lacksS256, serverMetadata, signIn, skipOf, wrongAddresses, type Issuer,
} from '../own/oauth.ts';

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
  if (lacks.length > 0) return { status: 'fail', message: `${at} lacks ${lacks.join(', ')}` };
  const faults = [
    ...wrongAddresses(ctx, server, found),
    ...(lacksS256(value) ? ['does not say that it takes S256'] : []),
    ...(scoped || hasScopes(value) ? [] : ['lists no scopes']),
  ];
  return faults.length === 0 ? { status: 'pass', message: `${at} has the endpoints, S256 and scopes` }
    : { status: 'warn', message: `${at} ${faults.join('; ')}` };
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

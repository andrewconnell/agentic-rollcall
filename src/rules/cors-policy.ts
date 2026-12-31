// What the API answers a browser that asks from another origin. A wildcard
// together with credentials, or the asking origin repeated with them, would
// let any site read the API as its visitor.
import { crossOriginCall, isRedirect, isWebPage, noAddress, pageSkip, redirectSkip } from '../own/api-calls.ts';
import { headerAsFound, cut, type Check } from '../own/check.ts';

const ORIGIN = 'https://rollcall.example';     // a name that no site can have
const ALLOWED = 'access-control-allow-origin';

export const corsPolicy: Check = {
  rule: 'cors-policy',
  judges: 'site',
  async run(ctx) {
    const response = await crossOriginCall(ctx, ORIGIN);
    if (response === null) return noAddress(ctx);
    if (response === 'web page') return pageSkip();
    if (isRedirect(response)) return redirectSkip(response.url);
    if (isWebPage(response)) return pageSkip();
    const url = cut(response.url);
    const allowed = response.headers.get(ALLOWED);
    if (allowed === null) {
      return {
        status: 'warn', message: `${url} answers another origin without ${ALLOWED}, so no browser lets that origin read it`,
      };
    }
    const found = headerAsFound(ALLOWED, allowed);
    if (allowed !== '*' && URL.parse(allowed)?.origin !== allowed) {
      return { status: 'warn', message: `${url} answers with ${found}, which is neither * nor one origin` };
    }
    const anyone = allowed === '*' || allowed === ORIGIN;
    if (anyone && response.headers.get('access-control-allow-credentials') === 'true') {
      return { status: 'fail', message: `${url} answers any origin with ${found} and allows credentials` };
    }
    return { status: 'pass', message: `${url} answers another origin with ${found}` };
  },
};

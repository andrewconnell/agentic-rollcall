import { sameHostname } from '../own/access.ts';
import { cut, type Check, type Finding } from '../own/check.ts';
import { isAtRoot, leadsTo, sameAddress, signIn, skipOf, type ResourceDocument } from '../own/oauth.ts';

const isAddress = (value: unknown): value is string =>
  typeof value === 'string' && ['http:', 'https:'].includes(URL.parse(value)?.protocol ?? '');

/**
 * Whether the document names what it was looked up for. One at the root of an origin holds for
 * every address there that agents call, so it may name one of them, or an address above it.
 */
function judged(document: ResourceDocument, addresses: string[]): Finding {
  const { url, finalUrl, asked, value: { resource } } = document;
  const at = cut(url);
  if (!isAddress(resource)) return { status: 'fail', message: `${at} has no resource that is an address` };
  const [named, called] = [new URL(resource), new URL(asked)];
  // the host that answered, after a redirect, is as good
  const here = finalUrl === url ? asked : new URL(finalUrl).origin + called.pathname;
  if (named.origin !== called.origin && named.origin !== new URL(here).origin) {
    const near = named.protocol === called.protocol && named.port === called.port && sameHostname(named.hostname, called.hostname);
    return near ? { status: 'warn', message: `${at} names ${cut(resource)}, which is not the address that agents call` }
      : { status: 'fail', message: `${at} names ${cut(resource)}, which is on another origin` };
  }
  const right = [asked, here].some((address) => sameAddress(resource, address))
    || (isAtRoot(document) && addresses.some((address) => leadsTo(resource, address)));
  return right ? { status: 'pass', message: `${at} names the resource ${cut(resource)}` }
    : { status: 'warn', message: `${at} names ${cut(resource)}, which is not the address that agents call` };
}

// a document at the root that names another resource there is not one for `asked`
const without = ({ url, asked, value: { resource } }: ResourceDocument): string[] =>
  (leadsTo(String(resource), asked) ? [] : [`${cut(asked)} has no document of its own: ${cut(url)} names ${cut(String(resource))}`]);

export const oauthProtectedResource: Check = {
  rule: 'oauth-protected-resource',
  judges: 'site',
  async run(ctx) {
    const survey = await signIn(ctx);
    const { resources, addresses, documents, lacking, failed } = survey;
    const files = [...new Map(documents.map((document) => [document.url, document])).values()];
    const verdicts = files.map((document) => judged(document, addresses));
    const wrong = verdicts.find(({ status }) => status === 'fail') ?? verdicts.find(({ status }) => status === 'warn');
    if (wrong !== undefined) return wrong;
    const missing = lacking.find(({ sure }) => sure);
    if (verdicts.length > 0) {
      const own = documents.filter(({ asked }) => resources.some(({ address }) => address === asked));
      const lacks = missing === undefined ? own.flatMap(without)[0] : `${cut(missing.address)} has no document of its own: ${missing.why}`;
      if (lacks !== undefined) {
        if (failed !== null) throw failed.error;
        return { status: 'warn', message: lacks };
      }
      return verdicts.length === 1 ? verdicts[0]!
        : { status: 'pass', message: `${verdicts.length} documents name the right resource, the first at ${cut(files[0]!.url)}` };
    }
    // what follows says that something is absent
    if (failed !== null) throw failed.error;
    if (missing !== undefined) {
      const { why } = resources.find(({ address }) => address === missing.address)!;
      return { status: 'fail', message: `${why}, but there is no document: ${missing.why}` };
    }
    return lacking.length > 0 ? { status: 'skip', message: `no document could be judged: ${lacking[0]!.why}` }
      : skipOf(survey, 'the site has no protected-resource document, and no resource of its own is known to need a token');
  },
};

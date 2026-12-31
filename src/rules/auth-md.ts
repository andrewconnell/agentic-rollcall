import { isObject } from '../adapters/shared.ts';
import { cut, homeIfPage, type homePage, type Check, type Finding, type SiteContext } from '../own/check.ts';
import { pageLinks } from '../own/links.ts';
import { authFile, ownHost, serverMetadata, signIn, skipOf, type ServerMetadata } from '../own/oauth.ts';

// at the start of a word, so that `disclaimer` does not count
const REGISTERS = /(?<![\p{L}\p{N}])(?:regist(?:er|ration)|sign[ -]?up|agent_auth|api[ -]?key|access[ -]?token|claim)/iu;
// not `register`, which is also for a race or a course, and not the door of a blog's own authors
const ACCOUNT = /\/(?:log|sign)[-_]?(?:in|up)(?:\.[a-z]+)?\/?$/i;

const agentAuth = (metadata: ServerMetadata): Record<string, unknown> | null => {
  const value = 'none' in metadata ? null : metadata.value['agent_auth'];
  return isObject(value) ? value : null;
};

// a link of the home page to a page of the site for signing in, which shows accounts but not that an agent can use one
function signInLink(ctx: SiteContext, { root, url }: Awaited<ReturnType<typeof homePage>>): string | null {
  return pageLinks(root, new URL(url)).pages.find((link) => ACCOUNT.test(link.url.pathname) && ownHost(ctx, link.url))?.url.href ?? null;
}

type AuthFile = Awaited<ReturnType<typeof authFile>>;

// `metadata` is null when it could not be read
function judged({ url, body }: Exclude<AuthFile, { none: string }>, metadata: ServerMetadata | null): Finding {
  const beside = metadata === null ? '; the OAuth metadata could not be read'
    : `, ${agentAuth(metadata) === null ? 'without' : 'with'} agent_auth in OAuth metadata`;
  return REGISTERS.test(body) ? { status: 'pass', message: `${cut(url)} tells an agent how to register${beside}` }
    : { status: 'warn', message: `${cut(url)} says nothing about how to register${beside}` };
}

export const authMd: Check = {
  rule: 'auth-md',
  judges: 'site',
  async run(ctx) {
    const site = new URL(ctx.site).origin;
    const file = await authFile(ctx, new URL('/auth.md', ctx.site).href);
    if (!('none' in file)) return judged(file, await serverMetadata(ctx, site).catch(() => null));
    const metadata = await serverMetadata(ctx, site);
    const skill = agentAuth(metadata)?.['skill'];
    const address = typeof skill === 'string' ? URL.parse(skill, site)?.href : undefined;
    const named = address === undefined ? file : await authFile(ctx, address);
    if (!('none' in named)) return judged(named, metadata);

    // what follows says that the file is absent
    const survey = await signIn(ctx);
    const { accounts, documents, failed } = survey;
    if (failed !== null) throw failed.error;
    const unsure = [file, named].find(({ sure }) => !sure);
    if (unsure !== undefined) return { status: 'skip', message: unsure.none };
    const sign = accounts ?? ('url' in metadata ? `${cut(metadata.url)} is OAuth metadata`
      : documents.length > 0 ? `${cut(documents[0]!.url)} is a protected-resource document` : null);
    if (sign !== null) return { status: 'fail', message: `${file.none}, but callers sign in: ${sign}` };
    const home = await homeIfPage(ctx);
    if (home === null) return skipOf(survey, `${ctx.site} is not a web page, and nothing else shows accounts or sign-in`);
    const link = signInLink(ctx, home);
    return link !== null ? { status: 'warn', message: `${file.none}, but the home page links to ${cut(link)}` }
      : skipOf(survey, 'the site shows no sign of accounts or sign-in, and has no auth.md');
  },
};

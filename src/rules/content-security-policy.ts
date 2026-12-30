import { headerAsFound, homeHeaders, type Check } from '../own/check.ts';

const NAME = 'Content-Security-Policy';
const REPORT = `${NAME}-Report-Only`;

/** The directive names of a policy, or of several joined by commas, in lower case. */
export function directives(value: string): string[] {
  return value.split(/[;,]/).map((part) => part.trim().split(/\s+/)[0]!.toLowerCase());
}

// default-src, script-src, script-src-elem and the like
const limitsLoading = (value: string): boolean =>
  directives(value).some((name) => /-src(-elem|-attr)?$/.test(name));

export const contentSecurityPolicy: Check = {
  rule: 'content-security-policy',
  judges: 'site',
  async run(ctx) {
    const { url, headers } = await homeHeaders(ctx);
    const enforced = headers.get(NAME) ?? '';
    if (limitsLoading(enforced)) {
      return { status: 'pass', message: `${url} sends ${headerAsFound(NAME, enforced)}` };
    }
    const reported = headers.get(REPORT) ?? '';
    if (limitsLoading(reported)) {
      return {
        status: 'warn',
        message: `${url} only reports, and does not enforce: ${headerAsFound(REPORT, reported)}`,
      };
    }
    return {
      status: 'fail',
      message: enforced === ''
        ? `${url} sends no ${NAME} header`
        : `${url} sends ${headerAsFound(NAME, enforced)}, which limits no source of scripts or other resources`,
    };
  },
};

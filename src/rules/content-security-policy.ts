import { headerAsFound, homeHeaders, type Check } from '../own/check.ts';

const NAME = 'Content-Security-Policy';
const REPORT = `${NAME}-Report-Only`;

// each directive of a policy, or of several joined by commas: its name in lower case, then its sources
const directives = (value: string): string[][] => value.split(/[;,]/).map((part) => {
  const [name, ...sources] = part.trim().split(/\s+/);
  return [name!.toLowerCase(), ...sources];
});

// default-src, script-src, script-src-elem and the like
const sourceDirectives = (value: string): string[][] =>
  directives(value).filter(([name]) => /-src(-elem|-attr)?$/.test(name!));

const limitsLoading = (value: string): boolean => sourceDirectives(value).length > 0;

// `default-src *` and no other source directive
function allowsAnySource(value: string): boolean {
  const found = sourceDirectives(value);
  return found.length === 1 && found[0]![0] === 'default-src' && found[0]!.includes('*');
}

export const contentSecurityPolicy: Check = {
  rule: 'content-security-policy',
  judges: 'site',
  async run(ctx) {
    const { url, headers } = await homeHeaders(ctx);
    const enforced = headers.get(NAME) ?? '';
    if (allowsAnySource(enforced)) {
      return {
        status: 'warn',
        message: `${url} sends ${headerAsFound(NAME, enforced)}, which restricts nothing`,
      };
    }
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

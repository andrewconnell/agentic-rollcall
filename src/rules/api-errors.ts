// What the API answers for an address that it does not have: JSON that says
// what went wrong, or a page made for people.
import { isObject } from '../adapters/shared.ts';
import { challengeOf } from '../own/access.ts';
import { isRedirect, missingCall, noAddress, redirectSkip } from '../own/api-calls.ts';
import { cut, isHtml, readJson, typeOf, type Check, type Finding } from '../own/check.ts';

const PROBLEM = 'application/problem+json';
const MEMBERS = ['type', 'title', 'status', 'detail'];
const ENOUGH = 2;          // of them, for JSON under another media type

export const apiErrors: Check = {
  rule: 'api-errors',
  judges: 'site',
  async run(ctx) {
    const missing = await missingCall(ctx);
    if (missing === null) return noAddress(ctx);
    const { response, apart } = missing;
    const { url, status, body } = response;
    if (isRedirect(response)) return redirectSkip(url);
    if (response.truncated) throw new Error(`${url} is larger than 5 MB`);
    const say = (verdict: Finding['status'], what: string): Finding =>
      ({ status: verdict, message: `${cut(url)} answered ${status}${what}` });
    if (status < 400) return say('warn', ', although nothing is there');
    const challenge = challengeOf(response);
    if (challenge !== null) return say('warn', ` with bot protection: ${cut(challenge)}`);
    if (isHtml(response)) {
      const page = ' with an HTML page';
      // a gate before the API often answers for it
      if (status === 401 || status === 403) return say('warn', page);
      return apart ? say('fail', page) : say('warn', `${page}, which may be that of the website and not of the API`);
    }
    if (body.trim() === '') return say('warn', ' without a body');
    const type = typeOf(response);
    const json = readJson(response);
    const value = json !== null && isObject(json.value) ? json.value : null;
    if (type === PROBLEM && value === null) return say('warn', ` with ${PROBLEM}, but its body is not a JSON object`);
    if (type === PROBLEM || (value !== null && MEMBERS.filter((member) => value[member] !== undefined).length >= ENOUGH)) {
      return say('pass', ' with JSON problem details');
    }
    return json === null ? say('warn', ` with ${cut(type || 'no media type')}, not JSON problem details`)
      : say('warn', ' with JSON that is not problem details');
  },
};

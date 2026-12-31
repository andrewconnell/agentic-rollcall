// Whether the responses of the API say how much a client may ask and how much
// of that is left, in the headers of the IETF draft or the older X- forms.
import { callApi, isRedirect, isWebPage, missingCall, noAddress, pageSkip, redirectSkip } from '../own/api-calls.ts';
import { cut, type Check } from '../own/check.ts';
import type { Fetched } from '../own/fetcher.ts';

// a part such as `minute` names the window
const QUOTA_NAME = /^(ratelimit-limit|x-rate-?limit-(limit(-[a-z0-9]+)?|[a-z0-9]+-limit))$/;
const LEFT_NAME = /^(ratelimit-remaining|x-rate-?limit-(remaining(-[a-z0-9]+)?|[a-z0-9]+-remaining))$/;
const QUOTA_POLICY = /(^|[;,])\s*(q\s*=\s*)?\d/i;      // an older draft starts with the number
const QUOTA_VALUE = /(^|[;,])\s*(limit|q)\s*=\s*\d/i;
const LEFT_VALUE = /(^|[;,])\s*(a|r|remaining)\s*=\s*\d/i;

interface Stated { quota: boolean; left: boolean }

function statedBy({ headers }: Fetched): Stated {
  const names = [...headers.keys()];
  const limit = headers.get('ratelimit') ?? '';
  return {
    quota: QUOTA_POLICY.test(headers.get('ratelimit-policy') ?? '') || QUOTA_VALUE.test(limit)
      || names.some((name) => QUOTA_NAME.test(name)),
    left: LEFT_VALUE.test(limit) || names.some((name) => LEFT_NAME.test(name)),
  };
}

export const apiRateLimits: Check = {
  rule: 'api-rate-limits',
  judges: 'site',
  async run(ctx) {
    const { called, redirected, failed } = await callApi(ctx);
    const answers = called.map(({ response }) => response);
    let unread = failed;
    let elsewhere = redirected[0];
    try {
      const missing = await missingCall(ctx);
      if (missing !== null && isRedirect(missing.response)) elsewhere ??= missing.response.url;
      else if (missing !== null) answers.push(missing.response);
    } catch (error) {
      unread ??= { error };
    }
    // a page is not an answer of the API, whatever its status
    const responses = answers.filter((response) => !isWebPage(response));
    if (responses.length === 0) {
      if (unread !== null) throw unread.error;
      if (answers.length > 0) return pageSkip();
      return elsewhere === undefined ? noAddress(ctx) : redirectSkip(elsewhere);
    }
    const stated = responses.map((response) => ({ url: cut(response.url), ...statedBy(response) }));
    const both = stated.find(({ quota, left }) => quota && left);
    if (both !== undefined) return { status: 'pass', message: `${both.url} states its quota and what remains of it` };
    const one = stated.find(({ quota, left }) => quota || left);
    if (one !== undefined) {
      const what = one.quota ? 'its quota, but not what remains of it' : 'what remains of its quota, but not the quota';
      return { status: 'warn', message: `${one.url} states ${what}` };
    }
    // an answer that was not read may be the one that states them
    if (unread !== null) throw unread.error;
    const worked = responses.find(({ status }) => status < 300);
    if (called.every(({ response }) => response !== worked)) {
      return { status: 'warn', message: 'no response of the API states a rate limit, but no operation answered with success' };
    }
    const { url } = worked!;
    return {
      status: 'fail',
      message: responses.length === 1 ? `the 1 response of the API states no rate limit: ${cut(url)}`
        : `none of the ${responses.length} responses of the API states a rate limit, such as that of ${cut(url)}`,
    };
  },
};

// One question only: an answer can cost the site money. The MCP tool is not
// asked for, as that takes a POST and a session.
import { isHtml, readJson, requireAnswer, typeOf, type Check } from '../own/check.ts';
import { readAddress } from '../own/files.ts';
import { isObject } from '../adapters/shared.ts';

const PATH = `/ask?query=${encodeURIComponent('What is this site about?')}&streaming=false&mode=list`;
// statuses that say something is there
const GUARDED = [400, 401, 403, 405];

export const nlwebAsk: Check = {
  rule: 'nlweb-ask',
  judges: 'site',
  async run(ctx) {
    const response = await readAddress(ctx, PATH, { guessed: true, accept: 'application/json' });
    requireAnswer(response);
    const { url, status, body, truncated } = response;
    if (status === 200 && truncated) throw new Error(`${url} is larger than 5 MB`);
    const html = isHtml(response);
    if (GUARDED.includes(status) && !html) {
      return { status: 'warn', message: `${url} answered ${status}: something is there, but it gave no answer` };
    }
    if (html) return { status: 'fail', message: `${url} answered ${status} with an HTML page` };
    if (status !== 200) return { status: 'fail', message: `${url} answered ${status}` };
    const json = readJson(response);
    const answer = json?.value;
    if ((isObject(answer) && (Array.isArray(answer.results) || answer.query_id !== undefined))
      || (typeOf(response) === 'text/event-stream' && /^data:/m.test(body))) {
      return { status: 'pass', message: `${url} answers the question` };
    }
    return json === null
      ? { status: 'fail', message: `${url} answered 200 with no NLWeb answer` }
      : { status: 'warn', message: `${url} answered JSON without results or a query_id` };
  },
};

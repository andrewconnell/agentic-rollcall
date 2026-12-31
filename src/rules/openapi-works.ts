// Whether a few safe operations of the API answer as its OpenAPI document
// says. Status and media type are compared, not the body with its schema.
import { challengeOf } from '../own/access.ts';
import { apiSite } from '../own/api.ts';
import { callApi, noOperation, redirectSkip, typesOf, type Called } from '../own/api-calls.ts';
import { cut, typeOf, type Check } from '../own/check.ts';
import type { OpenApi } from '../own/openapi.ts';

type Fault = { broken: boolean; why: string };

const HTML = /^(text\/html|application\/xhtml\+xml)$/;
const GONE = new Set([404, 405, 410]);

// every kind of JSON counts as one, and so does every kind of XML
const familyOf = (type: string): string => /[/+](json|xml)$/.exec(type)?.[1] ?? type;

const covers = (documented: string, type: string): boolean => documented === '*/*' || documented === '*'
  || (documented.endsWith('/*') ? type.startsWith(documented.slice(0, -1)) : familyOf(documented) === familyOf(type));

// how an answer differs from what the document says, or null when it does not
function faultOf(document: OpenApi, { operation, response }: Called): Fault | null {
  const { status } = response;
  const challenge = challengeOf(response);
  if (challenge !== null) return { broken: false, why: `met bot protection: ${cut(challenge)}` };
  // many APIs ask for a key that their document leaves out
  if (status === 401 || status === 403) {
    return { broken: false, why: `answered ${status}, as for a sign-in that is not documented` };
  }
  const named = (key: string) => operation.responses.find((each) => each.status.toUpperCase() === key);
  const own = named(String(status)) ?? named(`${Math.floor(status / 100)}XX`);
  const documented = own ?? named('DEFAULT');
  if (documented === undefined) return { broken: GONE.has(status), why: `answered ${status}, which is not documented` };
  if (own === undefined && status >= 400) {
    return { broken: false, why: `answered ${status}, which only the default response covers` };
  }
  if (documented.value['$ref'] !== undefined || status === 204 || status === 205) return null;
  const type = typeOf(response);
  const types = typesOf(document, operation, documented.value);
  if (types.length === 0) {
    return HTML.test(type) && status < 400 ? { broken: false, why: 'answered HTML, which is not documented' } : null;
  }
  if (types.some((each) => covers(each, type))) return null;
  const instead = `not ${cut(types[0]!)}`;
  if (status >= 400) return { broken: false, why: `answered ${status} with ${cut(type || 'no media type')}, ${instead}` };
  return HTML.test(type) ? { broken: true, why: `answered a web page, ${instead}` }
    : { broken: false, why: `answered ${cut(type || 'no media type')}, ${instead}` };
}

export const openapiWorks: Check = {
  rule: 'openapi-works',
  judges: 'site',
  async run(ctx) {
    const { called, redirected, failed } = await callApi(ctx);
    if (called.length === 0) {
      if (failed !== null) throw failed.error;
      return redirected.length > 0 ? redirectSkip(redirected[0]!) : noOperation(ctx);
    }
    const document = (await apiSite(ctx)).document!;       // the operations came from it
    const asked = `${called.length} ${called.length === 1 ? 'operation' : 'operations'} asked`;
    const says = `as ${cut(document.url)} says`;
    const nameOf = ({ operation }: Called): string => `GET ${cut(operation.path)}`;
    const faults = called.flatMap((each) => {
      const fault = faultOf(document, each);
      return fault === null ? [] : [{ broken: fault.broken, text: `${nameOf(each)} ${fault.why}` }];
    });
    if (faults.length === 0) {
      const first = called[0]!;
      return { status: 'pass', message: `the ${asked} answered ${says}, such as ${nameOf(first)} with ${first.response.status}` };
    }
    const broken = faults.filter((fault) => fault.broken);
    if (broken.length === called.length) {
      // one that could not be judged may be the one that works
      if (failed !== null) throw failed.error;
      // a file on a static host is often of an API elsewhere, and leaves that out
      if (redirected.length === 0 && called.some(({ stated }) => stated)) {
        return { status: 'fail', message: `none of the ${asked} works ${says}: ${broken[0]!.text}` };
      }
    }
    const { text } = broken[0] ?? faults[0]!;
    const guess = broken.length > 0 && !called.some(({ stated }) => stated) ? '; it names no server, so the API may be elsewhere' : '';
    return { status: 'warn', message: `${faults.length} of the ${asked} did not answer ${says}: ${text}${guess}` };
  },
};

// What an agent needs to call an operation: a name for it, what it does, and
// the shape of what goes in and comes out.
import { isObject } from '../adapters/shared.ts';
import { apiSite } from '../own/api.ts';
import { cut, type Check } from '../own/check.ts';
import type { OpenApi, Operation } from '../own/openapi.ts';

const MOST = 500;                  // operations that the reader keeps
const TYPES = 100;                 // media types of `produces`
const BODILESS = new Set(['204', '205']);
const STRUCTURED = /^(application|text)\/([\w.-]+\+)?(json|xml)\s*(;|$)|\+(json|xml)\s*(;|$)/i;

const hasText = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '';

// a reference that is left leads to another file, which is not read
const described = (value: unknown): boolean => isObject(value)
  && ['schema', 'content', '$ref'].some((member) => value[member] !== undefined);

// Many responses can share one `content`, which is read once.
function contentDescribed(content: Record<string, unknown>, seen: Map<object, boolean>): boolean {
  let found = seen.get(content);
  if (found === undefined) {
    const types = Object.entries(content);
    found = types.length > 0 && types.every(([type, media]) => !STRUCTURED.test(type)
      || (isObject(media) && (media['schema'] !== undefined || media['$ref'] !== undefined)));
    seen.set(content, found);
  }
  return found;
}

function answerDescribed(
  response: Record<string, unknown>, swagger: boolean, produces: unknown, seen: Map<object, boolean>,
): boolean {
  if (response['$ref'] !== undefined) return true;
  if (swagger) {
    const types: unknown[] = Array.isArray(produces) ? produces.slice(0, TYPES) : [];
    return response['schema'] !== undefined
      || (types.length > 0 && !types.some((type) => typeof type === 'string' && STRUCTURED.test(type)));
  }
  const { content } = response;
  return isObject(content) && contentDescribed(content, seen);
}

/** What the description of an operation lacks, or null when it is complete. */
function gapOf(
  { id, value, parameters, responses }: Operation, { root }: OpenApi, seen: Map<object, boolean>,
): string | null {
  if (id.trim() === '') return 'has no operationId';
  if (!hasText(value['description']) && !hasText(value['summary'])) return 'has no description or summary';
  const swagger = root['swagger'] !== undefined;
  const bare = parameters.find((parameter) => !described(parameter) && !(swagger && parameter['type'] !== undefined));
  if (bare !== undefined) {
    const name = typeof bare['name'] === 'string' ? ` ${cut(bare['name'])}` : '';
    return `has a parameter${name} without a schema`;
  }
  if (!responses.some(({ status }) => /^(2|default$)/i.test(status))) return 'has no success or default response';
  const produces = value['produces'] ?? root['produces'];
  const unshaped = responses.find(({ status, value: response }) => status.startsWith('2') && !BODILESS.has(status)
    && !answerDescribed(response, swagger, produces, seen));
  return unshaped === undefined ? null : `has a ${unshaped.status} response without a schema`;
}

export const openapiDetail: Check = {
  rule: 'openapi-detail',
  judges: 'site',
  async run(ctx) {
    const { document, other, failed } = await apiSite(ctx);
    if (document === null) {
      if (failed !== null) throw failed.error;
      const why = other === null ? 'no OpenAPI document' : `no OpenAPI document was read: ${cut(other)}`;
      return { status: 'skip', message: why };
    }
    const { operations } = document;
    const url = cut(document.url);
    const total = operations.length;
    if (total === 0) return { status: 'skip', message: `${url} has no operation` };
    const seen = new Map<object, boolean>();
    const gaps = operations.flatMap((operation) => {
      const gap = gapOf(operation, document, seen);
      return gap === null ? [] : [`${operation.method.toUpperCase()} ${cut(operation.path)} ${gap}`];
    });
    const complete = total - gaps.length;
    const counted = `${total === MOST ? 'first ' : ''}${total} ${total === 1 ? 'operation' : 'operations'}`;
    if (gaps.length === 0) {
      const all = total === 1 ? `the ${counted} is` : `all ${counted} are`;
      return { status: 'pass', message: `${url}: ${all} described in full` };
    }
    const message = `${url}: ${complete} of ${counted} ${complete === 1 ? 'is' : 'are'} described in full; ${gaps[0]!}`;
    // one terse operation does not fail a small API
    return { status: complete * 2 < total && gaps.length > 1 ? 'fail' : 'warn', message };
  },
};

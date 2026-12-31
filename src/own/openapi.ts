// Reads an OpenAPI document, in JSON or YAML, and its operations. Nothing here
// makes a request. A document can be hostile: every walk is bounded, and
// references are followed a few steps and never into one another. `charges.ts`
// has another reader, of the payment terms in `/openapi.json`.
import { parseDocument, visit } from 'yaml';
import { isObject } from '../adapters/shared.ts';

export interface Operation {
  method: string; path: string; id: string;             // id '' for none
  value: Record<string, unknown>;
  parameters: Array<Record<string, unknown>>;           // of the path and the operation, references followed
  responses: Array<{ status: string; value: Record<string, unknown> }>;
  open: boolean;                                        // may be called without signing in, as the document says
  unread: boolean;                                      // a part of what holds for it was not read, such as its parameters
}
// `stated`: the document names its servers, which else is the one that it was read from
export interface OpenApi { url: string; root: Record<string, unknown>; servers: string[]; stated: boolean; operations: Operation[] }

const METHODS = ['get', 'put', 'post', 'delete', 'patch', 'head', 'options', 'trace', 'query'];
const MOST_OPERATIONS = 500;
const MOST_LISTED = 100;            // parameters or responses of one operation, and servers
const MOST_YAML = 200 * 1024;       // characters: the parser holds the thread
const MOST_ALIASES = 100;           // each is looked up through the whole document
const STEPS = 10;                   // of references, one after another
const LONGEST_REF = 1_000;
const LONGEST_NAME = 200;           // of a parameter, to tell it from another

function segmentOf(segment: string): string {
  let plain = segment;
  try {
    plain = decodeURIComponent(segment);
  } catch {
    // taken as written
  }
  return plain.replaceAll('~1', '/').replaceAll('~0', '~');
}

function pointed(root: Record<string, unknown>, pointer: string): unknown {
  let value: unknown = root;
  for (const segment of pointer.split('/').map(segmentOf)) {
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, segment)) return undefined;
    value = (value as Record<string, unknown>)[segment];
  }
  return value;
}

/**
 * What a value stands for when it is a reference within the document (`#/...`), 10 steps at most.
 * A reference to another file, to nothing, or in a loop is given back as it is. `passed` is told of
 * each object that was left for what it refers to.
 */
export function resolveRef(
  root: Record<string, unknown>, value: unknown, passed: (reference: Record<string, unknown>) => void = () => {},
): unknown {
  let current = value;
  for (let step = 0; step < STEPS; step += 1) {
    if (!isObject(current)) return current;
    const { $ref } = current;
    if (typeof $ref !== 'string' || !$ref.startsWith('#/') || $ref.length > LONGEST_REF) return current;
    const target = pointed(root, $ref.slice(2));
    if (target === undefined) return current;
    passed(current);
    current = target;
  }
  return current;
}

// the value of a YAML text, or undefined when it cannot be read
function readYaml(text: string): unknown {
  try {
    // unique keys and messages that quote their line each take quadratic time
    const document = parseDocument(text, { logLevel: 'error', uniqueKeys: false, prettyErrors: false });
    if (document.errors.length > 0) return undefined;
    let aliases = 0;
    visit(document, { Alias: () => ((aliases += 1) > MOST_ALIASES ? visit.BREAK : undefined) });
    return aliases > MOST_ALIASES ? undefined : document.toJS() as unknown;
  } catch {
    return undefined;       // such as nesting deeper than the call stack
  }
}

/** True for a text that is read as YAML. In JSON no line starts so. */
export const isYaml = (body: string): boolean => /^\uFEFF?(openapi|swagger):/m.test(body);

function valueOf(url: string, body: string): unknown {
  const text = body.replace(/^\uFEFF/, '');
  try {
    return JSON.parse(text) as unknown;
  } catch {
    if (!isYaml(text)) return undefined;
  }
  if (text.length > MOST_YAML) throw new Error(`${url} is YAML larger than 200 KB, which is not read`);
  return readYaml(text);
}

// YAML reads an unquoted version as a number
const isDocument = ({ openapi, swagger, paths, webhooks, components }: Record<string, unknown>): boolean =>
  (/^3\./.test(String(openapi)) || swagger === '2.0' || swagger === 2) && [paths, webhooks, components].some(isObject);

const absolute = (address: string, base: string): string[] => {
  if (address.includes('{')) return [];
  const url = URL.parse(address, base);
  return url === null ? [] : [url.href];
};

// whether a value of `servers` names any
const given = (value: unknown): boolean => value !== undefined && !(Array.isArray(value) && value.length === 0);

const isStated = ({ swagger, schemes, host, basePath, servers }: Record<string, unknown>): boolean => (swagger === undefined
  ? given(servers) : [schemes, host, basePath].some((part) => part !== undefined));

function swaggerServers({ schemes, host, basePath }: Record<string, unknown>, url: URL): string[] {
  if (schemes === undefined && host === undefined && basePath === undefined) return [url.origin];
  const listed: unknown[] = Array.isArray(schemes) ? schemes : [];
  const scheme = listed.includes('https') ? 'https' : typeof listed[0] === 'string' ? listed[0] : url.protocol.slice(0, -1);
  const path = typeof basePath === 'string' ? basePath.replace(/^(?!\/)/, '/') : '/';
  return absolute(`${scheme}://${typeof host === 'string' ? host : url.host}${path}`, url.href);
}

function substituted({ url, variables }: Record<string, unknown>): string | null {
  if (typeof url !== 'string') return null;
  return url.replace(/\{([^{}]*)\}/g, (whole, name: string) => {
    const variable = isObject(variables) ? variables[name] : undefined;
    return isObject(variable) && typeof variable['default'] === 'string' ? variable['default'] : whole;
  });
}

// null stands for a server that cannot be read
const listedServers = (listed: unknown[], url: URL): Array<string | null> => listed.map((server) => {
  const address = isObject(server) ? substituted(server) : null;
  return address === null ? null : absolute(address, url.href)[0] ?? null;
});

function serversOf(root: Record<string, unknown>, url: URL): string[] {
  if (root['swagger'] !== undefined) return swaggerServers(root, url);
  const listed: unknown[] = Array.isArray(root['servers']) ? root['servers'] : [];
  if (listed.length === 0) return [url.origin];
  return listedServers(listed.slice(0, MOST_LISTED), url).filter((server) => server !== null);
}

/**
 * Says where an operation of the document answers: at its own `servers`, else at those of its path,
 * else at the document's. Every one is listed, and null stands for one that cannot be read. Without
 * any, it is the server that the document was read from, which is then not `stated`.
 */
export function serverReader(
  { root, url, servers, stated }: OpenApi,
): (operation: Operation) => { servers: Array<string | null>; stated: boolean } {
  const base = new URL(url);
  const read = once((value) => (Array.isArray(value) ? listedServers(value, base) : [null]));
  return ({ path, value }) => {
    if (root['swagger'] !== undefined) return { servers, stated };
    // the operation was read from this item
    const item = resolveRef(root, (root['paths'] as Record<string, unknown>)[path]) as Record<string, unknown>;
    const listed = [value['servers'], item['servers'], root['servers']].find(given);
    return listed === undefined ? { servers: [base.origin], stated: false } : { servers: read(listed), stated: true };
  };
}

function parametersOf(root: Record<string, unknown>, value: unknown): Array<Record<string, unknown>> {
  const listed: unknown[] = Array.isArray(value) ? value.slice(0, MOST_LISTED) : [];
  return listed.map((parameter) => resolveRef(root, parameter)).filter(isObject);
}

// whether a list of parameters holds one that `parametersOf` leaves out
const hasUnread = (root: Record<string, unknown>, value: unknown): boolean => value !== undefined
  && (!Array.isArray(value) || value.length > MOST_LISTED || value.some((each) => !isObject(resolveRef(root, each))));

// what a path item says beside a reference, and is not read
const SIBLINGS = ['parameters', 'servers', ...METHODS];

const short = (value: unknown): string | null => (typeof value === 'string' ? value.slice(0, LONGEST_NAME) : null);

// what tells one parameter from another, read once for each
function keyReader(): (parameter: Record<string, unknown>) => string | null {
  const keys = new Map<Record<string, unknown>, string | null>();
  return (parameter) => {
    let key = keys.get(parameter);
    if (key === undefined) {
      const name = short(parameter['name']);
      key = name === null ? null : JSON.stringify([name, short(parameter['in'])]);
      keys.set(parameter, key);
    }
    return key;
  };
}

// a parameter of the operation replaces one of the path with the same name and place
function merged(
  shared: Array<Record<string, unknown>>, own: Array<Record<string, unknown>>,
  keyOf: (parameter: Record<string, unknown>) => string | null,
): Array<Record<string, unknown>> {
  const replaced = new Set(own.map(keyOf).filter((key) => key !== null));
  return [...shared.filter((parameter) => !replaced.has(keyOf(parameter)!)), ...own];
}

function responsesOf(root: Record<string, unknown>, value: unknown): Operation['responses'] {
  if (!isObject(value)) return [];
  return Object.entries(value).filter(([status]) => /^([1-5](\d\d|XX)|default)$/i.test(status)).slice(0, MOST_LISTED)
    .map(([status, response]) => {
      const found = resolveRef(root, response);
      return { status, value: isObject(found) ? found : {} };
    });
}

// Many operations can share one object, through a path item that they refer
// to. What is read of it is kept, so that a large one is read once.
export function once<T>(read: (value: unknown) => T): (value: unknown) => T {
  const found = new Map<unknown, T>();
  return (value) => {
    if (!found.has(value)) found.set(value, read(value));
    return found.get(value)!;
  };
}

/** The security requirements that hold for an operation: its own, else those of the document. */
export const securityOf = (root: Record<string, unknown>, value: Record<string, unknown>): unknown => value['security'] ?? root['security'];

/** True for no requirement, and for one that asks for nothing. */
export const isOpen = (security: unknown): boolean => security === undefined || (Array.isArray(security)
  && (security.length === 0 || security.some((each) => isObject(each) && Object.keys(each).length === 0)));

function operationsOf(root: Record<string, unknown>): Operation[] {
  const found: Operation[] = [];
  const paths = isObject(root['paths']) ? root['paths'] : {};
  const responses = once((value) => responsesOf(root, value));
  const open = once(isOpen);
  const parameters = once((value) => parametersOf(root, value));
  const lost = once((value) => hasUnread(root, value));
  const keyOf = keyReader();
  for (const [path, written] of Object.entries(paths)) {
    if (found.length === MOST_OPERATIONS) break;
    let beside = false;
    const item = path.startsWith('/') ? resolveRef(root, written, (reference) => {
      beside ||= SIBLINGS.some((member) => reference[member] !== undefined);
    }) : null;
    if (!isObject(item)) continue;
    const unread = beside || item['$ref'] !== undefined || lost(item['parameters']);
    const shared = parameters(item['parameters']);
    for (const method of METHODS) {
      const value = item[method];
      if (!isObject(value)) continue;
      if (found.length === MOST_OPERATIONS) return found;
      found.push({
        method, path, value,
        id: typeof value['operationId'] === 'string' ? value['operationId'] : '',
        parameters: merged(shared, parameters(value['parameters']), keyOf),
        responses: responses(value['responses']),
        open: open(securityOf(root, value)),
        unread: unread || value['$ref'] !== undefined || lost(value['parameters']),
      });
    }
  }
  return found;
}

/**
 * The document that `body`, served from `url`, holds, or null when it is no OpenAPI 3 or Swagger 2.0
 * document. Throws for YAML too large to read, and for nothing else.
 */
export function parseOpenApi(url: string, body: string): OpenApi | null {
  const root = valueOf(url, body);
  if (!isObject(root) || !isDocument(root)) return null;
  return { url, root, servers: serversOf(root, new URL(url)), stated: isStated(root), operations: operationsOf(root) };
}

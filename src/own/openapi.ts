// Reads an OpenAPI document, in JSON or YAML, and its operations. Nothing here
// makes a request. A document can be hostile: every walk is bounded, and
// references are followed a few steps and never into one another.
import { parseDocument, visit } from 'yaml';
import { isObject } from '../adapters/shared.ts';

export interface Operation {
  method: string; path: string; id: string;             // id '' for none
  value: Record<string, unknown>;
  parameters: Array<Record<string, unknown>>;           // of the path and the operation, references followed
  responses: Array<{ status: string; value: Record<string, unknown> }>;
  open: boolean;                                        // may be called without signing in, as the document says
}
export interface OpenApi { url: string; root: Record<string, unknown>; servers: string[]; operations: Operation[] }

const METHODS = ['get', 'put', 'post', 'delete', 'patch', 'head', 'options', 'trace', 'query'];
const MOST_OPERATIONS = 500;
const MOST_LISTED = 100;            // parameters or responses of one operation, and servers
const MOST_YAML = 1024 * 1024;      // characters: the parser holds the thread
const MOST_ALIASES = 100;           // each is looked up through the whole document
const STEPS = 10;                   // of references, one after another
const LONGEST_REF = 1_000;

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
 * A reference to another file, to nothing, or in a loop is given back as it is.
 */
export function resolveRef(root: Record<string, unknown>, value: unknown): unknown {
  let current = value;
  for (let step = 0; step < STEPS; step += 1) {
    if (!isObject(current)) return current;
    const { $ref } = current;
    if (typeof $ref !== 'string' || !$ref.startsWith('#/') || $ref.length > LONGEST_REF) return current;
    const target = pointed(root, $ref.slice(2));
    if (target === undefined) return current;
    current = target;
  }
  return current;
}

// the value of a YAML text, or undefined when it cannot be read
function readYaml(text: string): unknown {
  try {
    const document = parseDocument(text, { logLevel: 'error', uniqueKeys: false });   // unique keys take quadratic time
    if (document.errors.length > 0) return undefined;
    let aliases = 0;
    visit(document, { Alias: () => ((aliases += 1) > MOST_ALIASES ? visit.BREAK : undefined) });
    return aliases > MOST_ALIASES ? undefined : document.toJS() as unknown;
  } catch {
    return undefined;       // such as nesting deeper than the call stack
  }
}

function valueOf(url: string, body: string): unknown {
  const text = body.replace(/^\uFEFF/, '');
  try {
    return JSON.parse(text) as unknown;
  } catch {
    if (!/^(openapi|swagger):/m.test(text)) return undefined;
  }
  if (text.length > MOST_YAML) throw new Error(`${url} is YAML larger than 1 MB, which is not read`);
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
 * else at the document's. Every one is listed, and null stands for one that cannot be read.
 */
export function serverReader({ root, url, servers }: OpenApi): (operation: Operation) => Array<string | null> {
  const base = new URL(url);
  const read = once((value) => (Array.isArray(value) ? listedServers(value, base) : [null]));
  const given = (value: unknown): boolean => value !== undefined && !(Array.isArray(value) && value.length === 0);
  return ({ path, value }) => {
    if (root['swagger'] !== undefined) return servers;
    // the operation was read from this item
    const item = resolveRef(root, (root['paths'] as Record<string, unknown>)[path]) as Record<string, unknown>;
    const listed = [value['servers'], item['servers'], root['servers']].find(given);
    return listed === undefined ? [base.origin] : read(listed);
  };
}

function parametersOf(root: Record<string, unknown>, value: unknown): Array<Record<string, unknown>> {
  const listed: unknown[] = Array.isArray(value) ? value.slice(0, MOST_LISTED) : [];
  return listed.map((parameter) => resolveRef(root, parameter)).filter(isObject);
}

// a parameter of the operation replaces one of the path with the same name and place
function merged(shared: Array<Record<string, unknown>>, own: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  const keyOf = ({ name, in: place }: Record<string, unknown>): string => JSON.stringify([name, place]);
  const replaced = new Set(own.filter(({ name }) => name !== undefined).map(keyOf));
  return [...shared.filter((parameter) => !replaced.has(keyOf(parameter))), ...own];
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
function once<T>(read: (value: unknown) => T): (value: unknown) => T {
  const found = new Map<unknown, T>();
  return (value) => {
    if (!found.has(value)) found.set(value, read(value));
    return found.get(value)!;
  };
}

// no requirement, or one that asks for nothing
const isOpen = (security: unknown): boolean => security === undefined || (Array.isArray(security)
  && (security.length === 0 || security.some((each) => isObject(each) && Object.keys(each).length === 0)));

function operationsOf(root: Record<string, unknown>): Operation[] {
  const found: Operation[] = [];
  const paths = isObject(root['paths']) ? root['paths'] : {};
  const responses = once((value) => responsesOf(root, value));
  const open = once(isOpen);
  for (const [path, written] of Object.entries(paths)) {
    const item = path.startsWith('/') ? resolveRef(root, written) : null;
    if (!isObject(item)) continue;
    const shared = parametersOf(root, item['parameters']);
    for (const method of METHODS) {
      const value = item[method];
      if (!isObject(value)) continue;
      if (found.length === MOST_OPERATIONS) return found;
      found.push({
        method, path, value,
        id: typeof value['operationId'] === 'string' ? value['operationId'] : '',
        parameters: merged(shared, parametersOf(root, value['parameters'])),
        responses: responses(value['responses']),
        open: open(value['security'] ?? root['security']),
      });
    }
  }
  return found;
}

/**
 * The document that `body`, served from `url`, holds, or null when it is no OpenAPI 3 or Swagger 2.0
 * document. Throws for YAML too large to read.
 */
export function parseOpenApi(url: string, body: string): OpenApi | null {
  const root = valueOf(url, body);
  if (!isObject(root) || !isDocument(root)) return null;
  return { url, root, servers: serversOf(root, new URL(url)), operations: operationsOf(root) };
}

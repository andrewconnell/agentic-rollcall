import { describe, expect, it } from 'vitest';
import { parseOpenApi, resolveRef, serverReader } from '../../src/own/openapi.ts';

const AT = 'https://a.test/docs/openapi.json';
const read = (value: unknown) => parseOpenApi(AT, typeof value === 'string' ? value : JSON.stringify(value));
const ok = { responses: { '200': { description: 'ok' } } };

describe('parseOpenApi', () => {
  it('reads an OpenAPI 3.1 document in JSON, with a byte order mark', () => {
    const found = read(`\uFEFF${JSON.stringify({
      openapi: '3.1.0', paths: { '/a': { get: { operationId: 'getA', ...ok }, summary: 'x' }, 'x-note': { get: ok } },
    })}`)!;
    expect(found.url).toBe(AT);
    expect(found.servers).toEqual(['https://a.test']);
    expect(found.operations).toEqual([{
      method: 'get', path: '/a', id: 'getA', value: { operationId: 'getA', ...ok }, parameters: [],
      responses: [{ status: '200', value: { description: 'ok' } }], open: true, unread: false,
    }]);
  });

  it('reads YAML, also with numbers for versions and statuses', () => {
    const found = read('openapi: 3.0.3\npaths:\n  /a:\n    post:\n      responses:\n        200:\n          description: ok\n')!;
    expect(found.operations[0]).toMatchObject({ method: 'post', id: '', responses: [{ status: '200' }] });
    expect(read('openapi: 3.1\nwebhooks: {}\n')!.operations).toEqual([]);
    expect(read('swagger: 2.0\npaths: {}\n')).not.toBeNull();
  });

  it('reads Swagger 2.0 and builds its server', () => {
    const swagger = (extra: object) => read({ swagger: '2.0', paths: {}, ...extra })!.servers;
    expect(swagger({ host: 'api.a.test', basePath: '/v1', schemes: ['http', 'https'] })).toEqual(['https://api.a.test/v1']);
    expect(swagger({ basePath: 'v2' })).toEqual(['https://a.test/v2']);
    expect(swagger({ host: 'api.a.test', schemes: ['http'] })).toEqual(['http://api.a.test/']);
    expect(swagger({ host: '{tenant}.a.test' })).toEqual([]);
    expect(swagger({})).toEqual(['https://a.test']);
  });

  it('makes servers absolute, with the defaults of their variables', () => {
    const found = read({
      openapi: '3.0.0', paths: {},
      servers: [
        { url: '/api' }, { url: 'https://{region}.a.test/{v}', variables: { region: { default: 'eu' }, v: { default: 'v1' } } },
        { url: 'https://{unknown}.a.test' }, {}, 'x', { url: 'http://[' },
      ],
    })!;
    expect(found.servers).toEqual(['https://a.test/api', 'https://eu.a.test/v1']);
    expect(read({ openapi: '3.0.0', paths: {}, servers: [] })!.servers).toEqual(['https://a.test']);
  });

  it('says whether an operation is open', () => {
    const open = (security: unknown, root?: unknown) => read({
      openapi: '3.0.0', security: root, paths: { '/a': { get: { security, ...ok } } },
    })!.operations[0]!.open;
    expect(open(undefined)).toBe(true);
    expect(open(undefined, [{ key: [] }])).toBe(false);
    expect(open([], [{ key: [] }])).toBe(true);
    expect(open([{ key: [] }, {}])).toBe(true);
    expect(open('yes')).toBe(false);
  });

  it('follows references to parameters, responses and path items, and lets an operation replace a parameter', () => {
    const found = read({
      openapi: '3.0.0',
      components: {
        parameters: { id: { name: 'id', in: 'path' } }, responses: { Ok: { description: 'ref' } },
        paths: { b: { get: { responses: { default: { $ref: '#/components/responses/Ok' }, 'x-a': {}, '201': null } } } },
      },
      paths: {
        '/a': {
          parameters: [{ $ref: '#/components/parameters/id' }, { name: 'q', in: 'query' }, 'x'],
          get: { parameters: [{ name: 'q', in: 'query', required: true }, { $ref: 'other.json#/P' }], ...ok },
        },
        '/b': { $ref: '#/components/paths/b' },
        '/c': 'nothing',
        '/d': { get: 'nothing' },
      },
    })!;
    expect(found.operations.map(({ path }) => path)).toEqual(['/a', '/b']);
    expect(found.operations[0]!.parameters).toEqual([
      { name: 'id', in: 'path' }, { name: 'q', in: 'query', required: true }, { $ref: 'other.json#/P' },
    ]);
    expect(found.operations[1]!.responses).toEqual([
      { status: '201', value: {} }, { status: 'default', value: { description: 'ref' } },
    ]);
  });

  // each would take a minute if it were read again for every operation
  it('reads once what many operations share', () => {
    const many = Object.fromEntries(Array.from({ length: 200_000 }, (_, index) => [`k${index}`, 0]));
    const paths = Object.fromEntries(Array.from({ length: 500 }, (_, index) => [`/p${index}`, { $ref: '#/components/item' }]));
    const found = read({
      openapi: '3.0.0', paths, security: [many], components: { item: { get: { responses: { ...many, '200': {} } } } },
    })!;
    expect(found.operations).toHaveLength(500);
  });

  // the parser's messages for each of these took minutes
  it.each([['tags', `a: ${'!t '.repeat(60_000)}`], ['commas', `a: [${','.repeat(200_000)}`]])(
    'is quick about YAML full of %s', (_name, rest) => {
      const start = performance.now();
      read(`openapi: 3.0.0\npaths: {}\n${rest}\n`);
      expect(performance.now() - start).toBeLessThan(5_000);
    },
  );

  // read again for every operation, it took minutes
  it('reads the name of a shared parameter once', () => {
    const paths = Object.fromEntries(Array.from({ length: 500 }, (_, index) => [`/p${index}`, { $ref: '#/components/item' }]));
    const parameters = Array.from({ length: 100 }, () => ({ $ref: '#/components/p' }));
    const body = { openapi: '3.0.0', paths, components: { p: { name: 'x'.repeat(2_000_000), in: 'query' }, item: { parameters, get: { parameters } } } };
    const start = performance.now();
    expect(read(body)!.operations).toHaveLength(500);
    expect(performance.now() - start).toBeLessThan(5_000);
  });

  it('keeps the first 500 operations', () => {
    const paths = Object.fromEntries(Array.from({ length: 600 }, (_, index) => [`/p${index}`, { get: ok }]));
    expect(read({ openapi: '3.0.0', paths })!.operations).toHaveLength(500);
    const threes = Object.fromEntries(Array.from({ length: 200 }, (_, index) => [`/p${index}`, { get: ok, put: ok, post: ok }]));
    expect(read({ openapi: '3.0.0', paths: threes })!.operations).toHaveLength(500);
  });

  it('is null for what is no OpenAPI document', () => {
    for (const body of [
      '{"ok":true}', '[]', '{"openapi":"2.0","paths":{}}', '{"openapi":"3.0.0"}', '{"swagger":"1.2","paths":{}}',
      'hello', 'title: x\n', 'openapi: 3.0.0\npaths: [\n', `openapi: 3.0.0\na: ${'['.repeat(100_000)}`, 'openapi: 3.0.0\npaths: {}\na: *nowhere\n',
    ]) expect(read(body), body.slice(0, 40)).toBeNull();
  });

  it('refuses YAML larger than 200 KB, and YAML with a great many aliases', () => {
    expect(() => read(`openapi: 3.0.0\npaths: {}\n#${'x'.repeat(200 * 1024)}`))
      .toThrow(`${AT} is YAML larger than 200 KB, which is not read`);
    expect(read(`openapi: 3.0.0\npaths: {}\na: &a 1\nb: [${'*a,'.repeat(101)}]\n`)).toBeNull();
    expect(read('openapi: 3.0.0\npaths: {}\na: &a 1\nb: *a\n')).not.toBeNull();
  });
});

describe('resolveRef', () => {
  const root = { a: { b: [{ $ref: '#/a/c~1d%20e' }], 'c/d e': 1 }, loop: { $ref: '#/loop' } };

  it('follows references, with escapes', () => {
    expect(resolveRef(root, { $ref: '#/a/b/0' })).toBe(1);
    expect(resolveRef(root, 5)).toBe(5);
  });

  it('stops at a loop, and keeps a reference that it cannot follow', () => {
    expect(resolveRef(root, root.loop)).toEqual({ $ref: '#/loop' });
    for (const $ref of ['b.json#/a', '#/missing', '#/a/b/0/x/y', '#/__proto__', '#/a/%', `#/${'a'.repeat(1001)}`]) {
      expect(resolveRef(root, { $ref })).toEqual({ $ref });
    }
  });
});

describe('serverReader', () => {
  const AT = 'https://a.test/docs/openapi.json';
  const read = (root: object) => {
    const document = parseOpenApi(AT, JSON.stringify(root))!;
    return document.operations.map(serverReader(document));
  };
  const servers = (...urls: unknown[]) => urls.map((url) => ({ url }));

  it('takes the servers of the operation, then of its path, then of the document', () => {
    expect(read({
      openapi: '3.1.0', servers: servers('/v1'), paths: {
        '/a': { get: {} },
        '/b': { servers: servers('https://b.test'), get: {}, post: { servers: servers('../c', 'https://d.test') } },
        '/e': { $ref: '#/components/pathItems/E' },
        '/f': { servers: [], get: { servers: [] } },
      },
      components: { pathItems: { E: { servers: servers('/e'), get: {} } } },
    })).toEqual([
      ['https://a.test/v1'], ['https://b.test/'], ['https://a.test/c', 'https://d.test/'], ['https://a.test/e'], ['https://a.test/v1'],
    ].map((listed) => ({ servers: listed, stated: true })));
  });

  it('gives null for a server that cannot be read', () => {
    expect(read({
      openapi: '3.1.0', servers: [...servers('https://{host}/', 1, 'https://[/'), 'x'],
      paths: { '/a': { get: {} }, '/b': { get: { servers: 'https://a.test' } } },
    })).toEqual([{ servers: [null, null, null, null], stated: true }, { servers: [null], stated: true }]);
  });

  it('falls back to the origin of the document, and reads Swagger 2.0', () => {
    expect(read({ openapi: '3.1.0', paths: { '/a': { get: {} } } })).toEqual([{ servers: ['https://a.test'], stated: false }]);
    expect(read({ swagger: '2.0', paths: { '/a': { get: {} } } })).toEqual([{ servers: ['https://a.test'], stated: false }]);
    expect(read({ swagger: '2.0', basePath: '/v2', paths: { '/a': { get: { servers: servers('/x') } } } }))
      .toEqual([{ servers: ['https://a.test/v2'], stated: true }]);
  });
});

describe('what holds for an operation and cannot be read', () => {
  const unread = (item: unknown, components: object = {}) =>
    read({ openapi: '3.1.0', paths: { '/a': item }, components })!.operations.map((each) => each.unread);
  const target = { pathItems: { A: { get: ok, summary: 'x' }, B: { $ref: '#/components/pathItems/A', parameters: [] } } };
  const A = '#/components/pathItems/A';

  it.each<[string, unknown]>([
    ['parameters beside a reference', { $ref: A, parameters: [] }], ['servers beside a reference', { $ref: A, servers: [] }],
    ['a method beside a reference', { $ref: A, post: {} }], ['a sibling further along', { $ref: '#/components/pathItems/B' }],
    ['a reference to nothing', { $ref: '#/components/pathItems/C', get: ok }], ['a reference to a file', { $ref: 'a.json', get: ok }],
    ['a reference that is no text', { $ref: 1, get: ok }], ['a reference in the operation', { get: { $ref: '#/x', ...ok } }],
    ['parameters that are no list', { parameters: { name: 'q', required: true }, get: ok }],
    ['parameters that are null', { get: { ...ok, parameters: null } }],
    ['a parameter that is no object', { get: { ...ok, parameters: ['q'] } }],
    ['a parameter that leads to no object', { get: { ...ok, parameters: [{ $ref: '#/openapi' }] } }],
    ['more parameters than are kept', { get: { ...ok, parameters: Array.from({ length: 101 }, () => ({ name: 'q' })) } }],
  ])('is said of %s', (_name, item) => expect(unread(item, target)).toEqual([true]));

  it('is not said of a plain reference, with a summary beside it, or of ordinary parameters', () => {
    expect(unread({ $ref: A, summary: 'x', description: 'y' }, target)).toEqual([false]);
    expect(unread({ parameters: [{ name: 'q' }], get: { ...ok, parameters: [] } })).toEqual([false]);
  });
});

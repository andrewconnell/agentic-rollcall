import { describe, expect, it } from 'vitest';
import { apiSite } from '../../src/own/api.ts';
import { context, HUGE, SITE, type Answer, type Canned } from '../rules/context.ts';

const json = (value: unknown, type = 'application/json'): Answer => ({ body: JSON.stringify(value), type });
const page = (body: string, head = ''): Answer => ({ body: `<!doctype html><html><head>${head}</head><body>${body}</body></html>`, type: 'text/html' });
const doc = (extra: object = {}): Answer => json({ openapi: '3.1.0', paths: {}, ...extra });
const CATALOG = '/.well-known/api-catalog';
const linkset = (...entries: unknown[]) => json({ linkset: entries }, 'application/linkset+json');

const survey = (files: Record<string, Canned>, site = SITE) => {
  const { ctx, asked } = context({ '/': page('Hi'), ...files }, [site], { site });
  return apiSite(ctx).then((found) => ({ ...found, asked }));
};

describe('apiSite: the document', () => {
  const NAMING: Array<[string, Record<string, Canned>]> = [
    ['service-desc of the API catalog', { [CATALOG]: linkset({ anchor: '/api', 'service-desc': [{ href: '/d.json' }] }) }],
    ['a Link header of the home page', { '/': { ...page('Hi'), headers: { link: '</d.json>; rel="service-desc"' } } }],
    ['a link element of the home page', { '/': page('Hi', '<link rel="service-desc" href="/d.json">') }],
    ['an entry of the AI catalog', {
      '/.well-known/ai-catalog.json': json({ entries: [{ identifier: 'a', type: 'application/vnd.oai.openapi+json', url: '/d.json' }] }),
    }],
    ['poppy.json', { '/.well-known/poppy.json': json({ protocol_version: '1', apis: [{ type: 'openapi', url: '/d.json' }] }) }],
  ];

  it.each(NAMING)('is found by %s', async (_name, files) => {
    const found = await survey({ ...files, '/d.json': doc() });
    expect(found.document!.url).toBe(`${SITE}d.json`);
    expect(found.sign).toEqual({ strong: true, why: `${SITE}d.json is an OpenAPI document` });
    // the usual address is asked too, as it can say what is paid, and no other guess
    expect(found.asked).toContain(`${SITE}openapi.json`);
    expect(found.asked).not.toContain(`${SITE}openapi.yaml`);
  });

  it.each(['/files/openapi.yaml', '/api-swagger.json', '/OpenAPI.yml'])('is found by the link %s of the home page', async (path) => {
    const found = await survey({ '/': page(`<a href="${path}">Spec</a>`), [path]: doc() });
    expect(found.document!.url).toBe(new URL(path, SITE).href);
  });

  it('takes no spec file of another domain that a page links to', async () => {
    const other = 'https://petstore.other.test/v2/swagger.json';
    const found = await survey({ '/': page(`<a href="${other}">Example</a>`), [other]: doc() });
    expect(found).toMatchObject({ document: null, other: null, sign: null, failed: null });
    expect(found.asked).not.toContain(other);
  });

  it('takes a spec file that a page links to on a subdomain', async () => {
    const own = 'https://api.a.test/openapi.json';
    const found = await survey({ '/': page(`<a href="${own}">Spec</a>`), [own]: doc() });
    expect(found.document!.url).toBe(own);
  });

  it('takes the first named address that parses, in the order of the sources, of the first 5', async () => {
    const links = [1, 2, 3, 4, 5].map((n) => `<a href="/${n}/openapi.json">x</a>`).join('');
    const found = await survey({
      [CATALOG]: linkset({ anchor: '/api', 'service-desc': '/first.json' }),
      '/': page(links), '/first.json': { body: 'type Query', type: 'text/plain' }, '/1/openapi.json': doc(), '/2/openapi.json': doc(),
    });
    expect(found.document!.url).toBe(`${SITE}1/openapi.json`);
    expect(found.other).toBe(`${SITE}first.json is not an OpenAPI document`);
    const none = await survey({ '/': page(`<a href="/0/openapi.json">x</a>${links}`), '/5/openapi.json': doc() });
    expect(none.document).toBeNull();
    expect(none.asked).not.toContain(`${SITE}5/openapi.json`);
  });

  it.each(['/cart/add', '/spec?action=add-to-cart', 'https://b.test/logout', '/spec?a=%zz', '/openapi.json?action=logout', '/logout%2fopenapi.json', '/cart/add/openapi.json', '/cart/add;v=openapi.json', '/logout-openapi.json'])(
    'does not ask for %s, which the site names as a description', async (href) => {
      const address = new URL(href, SITE).href;
      const naming: Array<Record<string, Canned>> = [
        { [CATALOG]: linkset({ anchor: '/api', 'service-desc': [{ href }] }) },
        { '/': { ...page('Hi'), headers: { link: `<${href}>; rel="service-desc"` } } },
      ];
      for (const files of naming) {
        const found = await survey({ ...files, [address]: doc() });
        expect(found.asked).not.toContain(address);
        expect(found).toMatchObject({ document: null, failed: null, sign: { strong: true } });
        expect(found.other).toMatch(/ was not asked: its (address|query) /);
      }
    });

  it('asks for a spec file under any address, and for a description on another host', async () => {
    for (const href of ['/specs/openapi.json?v=1', 'https://b.test/spec?format=json']) {
      const found = await survey({ [CATALOG]: linkset({ anchor: '/api', 'service-desc': [{ href }] }), [href]: doc() });
      expect(found.document!.url).toBe(new URL(href, SITE).href);
    }
  });

  it.each([
    '/openapi.json', '/openapi.yaml', '/.well-known/openapi.json', '/api/openapi.json', '/v1/openapi.json',
    '/docs/openapi.json', '/swagger.json', '/v3/api-docs',
  ])('is found by the guess %s', async (path) => {
    const found = await survey({ [path]: doc() });
    expect(found.document!.url).toBe(new URL(path, SITE).href);
    expect(found.sign!.strong).toBe(true);
  });

  it('guesses when no named address has a document', async () => {
    const found = await survey({ '/': page('<a href="/gone/openapi.json">x</a>'), '/swagger.json': doc() });
    expect(found.document!.url).toBe(`${SITE}swagger.json`);
  });

  it('says why a named description was not read', async () => {
    const named = (answer: Answer) => survey({ '/': page('Hi', '<link rel="service-desc" href="/d">'), '/d': answer });
    await expect(named({ status: 401 })).resolves.toMatchObject({ other: `${SITE}d answered 401`, document: null });
    await expect(named({ status: 403 })).resolves.toMatchObject({ other: `${SITE}d answered 403` });
    for (const answer of [{ status: 404 }, page('docs')]) {
      await expect(named(answer)).resolves.toMatchObject({ other: null, sign: { strong: true }, failed: null });
    }
  });

  it('does not ask a private address, and takes its naming for a sign', async () => {
    const found = await survey({ '/': page('Hi', '<link rel="service-desc" href="http://localhost:3000/d.json">') });
    expect(found.asked.filter((url) => url.includes('localhost'))).toEqual([]);
    expect(found.sign).toEqual({ strong: true, why: 'http://localhost:3000/d.json is named as a description of the API' });
  });

  it('counts a guess that could not be read only when there is a sign', async () => {
    const files = { '/v3/api-docs': { status: 500 }, '/openapi.yaml': new Error('reset') };
    await expect(survey(files)).resolves.toMatchObject({ sign: null, failed: null });
    const found = await survey({ ...files, '/': page('<a href="/developers">API</a>') });
    expect(String(found.failed!.error)).toContain('reset');
  });

  it('keeps the first named address that could not be read', async () => {
    const found = await survey({
      '/': page('<a href="/a/openapi.json">x</a><a href="/b/openapi.json">x</a>'),
      '/a/openapi.json': { status: 503 }, '/b/openapi.json': HUGE,
    });
    expect(String(found.failed!.error)).toContain('answered 503');
  });

  it('reads the usual address beside another document, for what it says is paid', async () => {
    const files = { '/': page('Hi', '<link rel="service-desc" href="/d.json">'), '/d.json': doc() };
    await expect(survey({ ...files, '/openapi.json': doc() })).resolves.toMatchObject({ beside: { url: `${SITE}openapi.json` } });
    const reasons = { 503: 'answered 503', 401: 'answered 401', 403: 'answered 403' };
    for (const [status, why] of Object.entries(reasons)) {
      await expect(survey({ ...files, '/openapi.json': { status: Number(status) } })).resolves.toMatchObject({
        beside: { unread: `${SITE}openapi.json ${why}` }, failed: null,
      });
    }
    await expect(survey(files)).resolves.toMatchObject({ beside: null });
    await expect(survey({ '/openapi.json': doc() })).resolves.toMatchObject({ beside: null });
  });

  it('takes no web page for YAML', async () => {
    const found = await survey({ '/openapi.json': page(`<pre>\nopenapi: 3.0.0\n${'x'.repeat(200 * 1024)}</pre>`) });
    expect(found).toMatchObject({ document: null, other: null, sign: null });
    const feed = { body: `<feed>\nopenapi: 3.0.0\n</feed>`, type: 'application/xml' };
    await expect(survey({ '/': page('Hi', '<link rel="service-desc" href="/d">'), '/d': feed })).resolves
      .toMatchObject({ other: `${SITE}d is not an OpenAPI document` });
  });

  it('reads no more than 3 YAML files', async () => {
    const broken = { body: 'openapi: 3.0.0\npaths: [\n' };
    const names = ['/a', '/b', '/c', '/d'];
    const links = Object.fromEntries(names.map((name) => [name, broken]));
    const found = await survey({ '/': page('Hi', names.map((name) => `<link rel="service-desc" href="${name}">`).join('')), ...links, '/openapi.yaml': broken });
    expect(found).toMatchObject({ document: null, other: `${SITE}a is not an OpenAPI document`, failed: null });
    const guessed = await survey({ '/.well-known/openapi.json': broken, '/openapi.json': broken, '/openapi.yaml': broken, '/swagger.json': broken });
    expect(guessed.other).toBe(`${SITE}swagger.json was not read: Rollcall reads at most 3 YAML files of a site`);
  });

  it('counts a YAML document too large to read, with a sign or without', async () => {
    const large = { body: `openapi: 3.0.0\n#${'x'.repeat(200 * 1024)}`, type: 'text/yaml' };
    const other = `${SITE}openapi.yaml is YAML larger than 200 KB, which is not read`;
    await expect(survey({ '/openapi.yaml': large })).resolves.toMatchObject({ document: null, failed: null, other, sign: { strong: false, why: other } });
    const named = await survey({ '/': page('Hi', '<link rel="service-desc" href="/d">'), '/d': large });
    expect(named).toMatchObject({ failed: null, other: `${SITE}d is YAML larger than 200 KB, which is not read`, sign: { strong: true } });
  });

  it('reads the files of the site that name an API, or says that it could not', async () => {
    for (const path of [CATALOG, '/', '/.well-known/ai-catalog.json', '/.well-known/poppy.json']) {
      const found = await survey({ [path]: { status: 500 } });
      expect(String(found.failed!.error), path).toContain('answered 500');
    }
    await expect(survey({ '/': { status: 403 } }).then(({ failed }) => String(failed!.error))).resolves.toContain('answered 403');
    await expect(survey({ '/': HUGE })).resolves.toHaveProperty('failed.error');
  });

  it('passes over an entry without an address that can be read', async () => {
    const found = await survey({
      '/.well-known/ai-catalog.json': json({ entries: [{ identifier: 'a', type: 'application/openapi+json', data: {} }] }),
      '/.well-known/poppy.json': json({ protocol_version: '1', apis: [{ type: 'openapi', url: 'http://[' }] }),
    });
    expect(found.sign).toBeNull();
  });

  it('reads the Link header of a home page that is no web page', async () => {
    const found = await survey({ '/': { ...json({ ok: true }), headers: { link: '</d.json>; rel=service-desc' } }, '/d.json': doc() });
    expect(found.document!.url).toBe(`${SITE}d.json`);
  });
});

describe('apiSite: links of documentation pages', () => {
  const docs = page('<a href="/ref/openapi.json">Spec</a><a href="https://other.test/openapi.json">Example</a>');

  it('does not open a page of documentation whose address names an act', async () => {
    const found = await survey({ '/': page('<a href="/developers/register">API docs</a>'), '/developers/register': docs });
    expect(found.document).toBeNull();
    expect(found.asked).not.toContain(`${SITE}developers/register`);
  });

  it('finds the document that the page of the API docs link leads to', async () => {
    const found = await survey({ '/': page('<a href="/developers">API docs</a>'), '/developers': docs, '/ref/openapi.json': doc() });
    expect(found.document!.url).toBe(`${SITE}ref/openapi.json`);
    expect(found.asked).not.toContain('https://other.test/openapi.json');
  });

  it('finds it from service-doc of the API catalog', async () => {
    const found = await survey({
      [CATALOG]: linkset({ anchor: '/api', 'service-doc': [{ href: '/developers' }, { href: 'https://other.test/d' }] }),
      '/developers': docs, '/ref/openapi.json': doc(),
    });
    expect(found.document).not.toBeNull();
    expect(found.asked).not.toContain('https://other.test/d');
  });

  it('leaves a page that cannot be read, and a link that leads to no document', async () => {
    for (const answer of [new Error('reset'), { status: 404 }, json({}), docs]) {
      const found = await survey({ '/': page('<a href="/developers">API docs</a>'), '/developers': answer });
      expect(found).toMatchObject({ document: null, other: null, failed: null, sign: { strong: false } });
    }
  });
});

describe('apiSite: the sign', () => {
  it('is strong when the API catalog lists an API', async () => {
    const found = await survey({ [CATALOG]: linkset({ anchor: `${SITE}api`, status: [{ href: '/s' }] }) });
    expect(found.sign).toEqual({ strong: true, why: `the API catalog ${SITE.slice(0, -1)}${CATALOG} lists an API` });
  });

  it.each(['API', 'Api docs', 'API Reference', 'API documentation', 'REST API', 'public api', 'Developer API'])(
    'is weak with a link %s of the home page', async (text) => {
      const found = await survey({ '/': page(`<a href="https://developers.a.test/">${text}</a>`) });
      expect(found.sign).toEqual({ strong: false, why: 'the home page links to https://developers.a.test/ as its API' });
    },
  );

  it('takes www for the same site', async () => {
    const found = await survey({ 'https://www.a.test/': page('<a href="https://docs.a.test/">API</a>') }, 'https://www.a.test/');
    expect(found.sign).toMatchObject({ strong: false });
  });

  it('is absent for another text or another host', async () => {
    const found = await survey({ '/': page('<a href="/x">Our API story</a><a href="https://other.test/">API</a><a href="#api">API</a>') });
    expect(found).toMatchObject({ sign: null, document: null, other: null, failed: null, bases: [] });
    expect(found.catalog).toEqual({ none: `${SITE.slice(0, -1)}${CATALOG} answered 404` });
  });
});

describe('apiSite: the API catalog', () => {
  const read = (value: unknown, type?: string) => survey({ [CATALOG]: json(value, type) }).then(({ catalog }) => catalog);
  const url = `${SITE.slice(0, -1)}${CATALOG}`;

  it('reads items and anchors, a relation as a list, an object or a string', async () => {
    await expect(read({
      linkset: [
        { anchor: url, item: [{ href: '/a' }, { href: '/b' }] },
        { anchor: '/c', 'service-desc': { href: '/c.json' } },
        { anchor: '/d', 'service-meta': '/m' },
        { anchor: '/e', 'api-catalog': [{ href: '/more' }] },
        { 'service-doc': [{ href: '/f' }] },
        'x',
      ],
    }, 'application/linkset+json')).resolves.toEqual({
      url, type: 'application/linkset+json', shaped: false,
      apis: [
        { address: `${SITE}a`, descriptions: [] }, { address: `${SITE}b`, descriptions: [] },
        { address: `${SITE}c`, descriptions: [`${SITE}c.json`] }, { address: `${SITE}d`, descriptions: [] },
      ],
    });
  });

  it('is shaped when every relation is a list of objects with href', async () => {
    await expect(read({ linkset: [{ anchor: '/a', status: [{ href: '/s' }] }] })).resolves.toMatchObject({ shaped: true });
    await expect(read({ linkset: [{ anchor: '/a', status: [{}] }] })).resolves.toMatchObject({ shaped: false });
  });

  // RFC 9727, appendix A
  it('reads the example of the specification, also with a string for a relation', async () => {
    const found = await read({
      linkset: [{
        anchor: 'https://developer.example.com/apis/foo_api',
        'service-desc': [{ href: 'https://developer.example.com/apis/foo_api/spec', type: 'application/yaml' }],
        'service-doc': 'https://developer.example.com/apis/foo_api/doc',
      }],
    });
    expect(found).toMatchObject({
      apis: [{
        address: 'https://developer.example.com/apis/foo_api',
        descriptions: ['https://developer.example.com/apis/foo_api/spec'],
      }],
    });
  });

  it('is none for what is no linkset', async () => {
    await expect(read({ ok: true })).resolves.toEqual({ none: `${url} has no linkset` });
    await expect(survey({ [CATALOG]: page('x') })).resolves.toMatchObject({ catalog: { none: `${url} is HTML, not JSON` } });
    await expect(survey({ [CATALOG]: { status: 502 } })).resolves.toMatchObject({ catalog: { unread: expect.anything() } });
  });
});

describe('apiSite: one API named twice in the catalog', () => {
  it('counts it once, with its descriptions', async () => {
    const found = await survey({
      [CATALOG]: linkset(
        { anchor: `${SITE}.well-known/api-catalog`, item: [{ href: '/api' }] },
        { anchor: '/api/', 'service-desc': [{ href: '/d.json' }] },
        { anchor: '/api', 'service-desc': [{ href: '/d.json' }, { href: '/e.json' }] },
      ),
    });
    expect(found.catalog).toMatchObject({ apis: [{ address: `${SITE}api`, descriptions: [`${SITE}d.json`, `${SITE}e.json`] }] });
  });
});

describe('apiSite: the addresses of the API', () => {
  const bases = (extra: object, site = SITE) => survey({ '/openapi.json': doc(extra) }, site).then((found) => found.bases);
  const paths = (...list: string[]) => Object.fromEntries(list.map((path) => [path, {}]));

  it('adds the segments that all paths share, without the last of each', async () => {
    await expect(bases({ servers: [{ url: '/' }], paths: paths('/api/v1/a', '/api/v1/b/{id}') }))
      .resolves.toEqual([{ url: `${SITE}api/v1`, apart: true, stated: true }]);
    await expect(bases({ servers: [{ url: '/' }], paths: paths('/a', '/b') }))
      .resolves.toEqual([{ url: SITE.slice(0, -1), apart: false, stated: true }]);
    await expect(bases({ servers: [{ url: '/v2//' }], paths: { ...paths('/{t}/a', '/{t}/b'), 'x-note': {} } }))
      .resolves.toEqual([{ url: `${SITE}v2`, apart: true, stated: true }]);
    await expect(bases({ paths: paths('/api/a', '/other/b') })).resolves.toEqual([{ url: SITE.slice(0, -1), apart: false, stated: false }]);
  });

  it('adds nothing for a document without paths', async () => {
    await expect(bases({ paths: undefined, components: {} })).resolves.toEqual([{ url: SITE.slice(0, -1), apart: false, stated: false }]);
  });

  it('takes another host for apart, and www for the same', async () => {
    await expect(bases({ servers: [{ url: 'https://api.a.test' }] })).resolves.toEqual([{ url: 'https://api.a.test', apart: true, stated: true }]);
    await expect(bases({ servers: [{ url: 'https://www.a.test/?x#y' }] })).resolves.toEqual([{ url: 'https://www.a.test', apart: false, stated: true }]);
  });

  it('leaves out an address that may not be asked', async () => {
    await expect(bases({ servers: [{ url: 'http://localhost:3000' }] })).resolves.toEqual([]);
  });

  it('adds the addresses of the API catalog, without repeats', async () => {
    const found = await survey({
      [CATALOG]: linkset({ anchor: `${SITE}api/`, 'service-desc': '/d.json' }, { item: [{ href: '/v1' }, { href: 'http://10.0.0.1/' }] }),
      '/d.json': doc({ servers: [{ url: '/api' }] }),
    });
    expect(found.bases).toEqual([{ url: `${SITE}api`, apart: true, stated: true }, { url: `${SITE}v1`, apart: true, stated: true }]);
  });

  it('is surveyed once for a run', async () => {
    const { ctx, asked } = context({ '/': page('Hi') });
    expect(await apiSite(ctx)).toBe(await apiSite(ctx));
    expect(asked.filter((url) => url.endsWith('/swagger.json'))).toHaveLength(1);
  });
});

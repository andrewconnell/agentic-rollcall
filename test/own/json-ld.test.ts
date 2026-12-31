import { describe, expect, it } from 'vitest';
import { parseHtml } from '../../src/own/check.ts';
import { microdataTypes, microdataValue, nameOf, rdfaTypes, readJsonLd } from '../../src/own/json-ld.ts';

const URL_ = 'https://a.test/post';
const script = (text: string, type = 'application/ld+json') => `<script type="${type}">${text}</script>`;
const ld = (value: unknown) => script(JSON.stringify(value));
const read = (html: string) => readJsonLd(parseHtml(html), URL_);
const context = 'https://schema.org';

describe('readJsonLd', () => {
  it('reads an entity of one block', () => {
    const data = read(ld({ '@context': context, '@type': 'Article', headline: 'A' }));
    expect(data).toEqual({
      blocks: 1, broken: [], bare: [], references: new Set(),
      entities: [{ types: ['Article'], id: null, properties: { headline: 'A' }, top: true }],
    });
  });

  it.each(['schema:Article', 'https://schema.org/Article', 'http://schema.org/Article',
    'https://www.schema.org/Article', 'Article'])('takes the type %s as Article', (type) => {
    expect(read(ld({ '@context': context, '@type': type })).entities[0]!.types).toEqual(['Article']);
  });

  it('takes a list of types, and leaves out what is no name', () => {
    const data = read(ld({ '@context': context, '@type': ['Article', 3, 'schema:Product', 'Article'] }));
    expect(data.entities[0]!.types).toEqual(['Article', 'Product']);
  });

  it('takes each entry of @graph and of a root list as a top entity', () => {
    const graph = read(ld({ '@context': context, '@graph': [{ '@type': 'WebSite' }, { '@type': 'Person' }] }));
    expect(graph.entities.map(({ types, top }) => [types[0], top])).toEqual([['WebSite', true], ['Person', true]]);
    expect(graph.bare).toEqual([]);
    const list = read(ld([{ '@context': context, '@type': 'WebSite' }, { '@context': context, '@type': 'Person' }]));
    expect(list.entities.map(({ types, top }) => [types[0], top])).toEqual([['WebSite', true], ['Person', true]]);
    expect(list.bare).toEqual([]);
  });

  it.each([
    ['an object', { '@vocab': 'https://schema.org/', pic: { '@type': '@id', '@id': 'schema:image' } }],
    ['a list', ['https://schema.org', { '@language': 'en' }]],
  ])('reads nothing from a @context given as %s', (_name, given) => {
    const data = read(ld({ '@context': given, '@type': 'Article' }));
    expect(data.bare).toEqual([]);
    expect(data.entities).toHaveLength(1);
  });

  it('joins the nodes of one @id over two blocks', () => {
    const data = read(ld({ '@context': context, '@type': 'Organization', '@id': '#org', name: 'A' })
      + ld({ '@context': context, '@id': 'https://a.test/post#org', logo: '/l.png', name: 'B' }));
    expect(data.bare).toEqual([]);
    expect(data.entities).toEqual([{
      types: ['Organization'], id: 'https://a.test/post#org', top: true,
      properties: { name: ['A', 'B'], logo: '/l.png' },
    }]);
  });

  it('makes a nested node top when another node of its @id is', () => {
    const data = read(ld({ '@context': context, '@type': 'Article', publisher: { '@type': 'Organization', '@id': '#o' } })
      + ld({ '@context': context, '@type': 'Organization', '@id': '#o', name: 'A' }));
    expect(data.entities.map(({ top }) => top)).toEqual([true, true]);
  });

  it('records what another node points to, with the @id resolved', () => {
    const data = read(ld({ '@context': context, '@graph': [
      { '@type': 'Article', author: { '@id': '#me' }, about: [{ '@id': '/x', '@context': context }] },
      { '@id': '#alone' },
    ] }));
    expect(data.references).toEqual(new Set(['https://a.test/post#me', 'https://a.test/x']));
    expect(data.entities).toHaveLength(1);
  });

  it.each([
    ['its @type', { '@type': 'Organization', '@id': '#x' }],
    ['properties', { '@id': '#x', name: 'P' }],
  ])('records a nested node with %s beside @id as a pointer to the top node of that @id', (_name, nested) => {
    const top = { '@type': 'Organization', '@id': '#x', name: 'A' };
    for (const graph of [[top, { '@type': 'Article', publisher: nested }], [{ '@type': 'Article', publisher: nested }, top]]) {
      expect(read(ld({ '@context': context, '@graph': graph })).references).toEqual(new Set(['https://a.test/post#x']));
    }
  });

  it('records no pointer for a node that is only embedded', () => {
    const nested = { '@type': 'Organization', '@id': '#x', name: 'A' };
    expect(read(ld({ '@context': context, '@graph': [{ '@type': 'Article', publisher: nested }] })).references)
      .toEqual(new Set());
  });

  it('keeps an @id that is no URL as it is', () => {
    expect(read(ld({ '@context': context, '@type': 'Thing', '@id': 'http://[' })).entities[0]!.id).toBe('http://[');
  });

  it('walks @list and @set, and takes a value object as no node', () => {
    const data = read(ld({ '@context': context, '@type': 'ItemList',
      itemListElement: { '@list': [{ '@type': 'ListItem' }] }, about: { '@set': [{ '@type': 'Thing' }] },
      datePublished: { '@type': 'Date', '@value': '2026-01-01' }, mainEntity: { name: 'untyped' } }));
    expect(data.entities.map(({ types }) => types[0])).toEqual(['ItemList', 'ListItem', 'Thing']);
  });

  it('keeps a key named __proto__ as a property', () => {
    const data = read(script(`{"@context":"${context}","@type":"Thing","__proto__":{"a":1}}`));
    expect(Object.keys(data.entities[0]!.properties)).toEqual(['__proto__']);
  });

  it('reads markup in a string as served', () => {
    const data = read(script(`{"@context":"${context}","@type":"Thing","text":"<a href=/x/>y</a>"}`));
    expect(data.entities[0]!.properties['text']).toBe('<a href=/x/>y</a>');
  });

  it.each([
    ['<!--\n', '\n-->'],
    ['//<![CDATA[\n', '\n//]]>'],
    ['/* <![CDATA[ */', '/* ]]> */'],
    ['<![CDATA[', ']]>'],
  ])('reads a block wrapped in %j', (before, after) => {
    const data = read(script(`${before}{"@context":"${context}","@type":"Thing"}${after}`));
    expect(data.broken).toEqual([]);
    expect(data.entities).toHaveLength(1);
  });

  it('reads the script type in any case and with parameters', () => {
    expect(read(script('{"@type":"Thing"}', 'Application/LD+JSON; charset=utf-8')).blocks).toBe(1);
  });

  it('ignores a block of white space, other scripts and what only scripting off shows', () => {
    const data = read(`${script(' \n ')}${script('{', 'application/json')}<script>x</script>`
      + `<noscript>${ld({})}</noscript><template>${ld({})}</template>`);
    expect(data).toMatchObject({ blocks: 0, broken: [], bare: [], entities: [] });
  });

  it.each([
    ['{"@type":"Thing",}', 'is not JSON'],
    ['{"@type":', 'is not JSON'],
    ['"Thing"', 'is not an object or a list'],
    ['null', 'is not an object or a list'],
  ])('calls %s broken', (text, reason) => {
    const data = read(ld({ '@context': context, '@type': 'Thing' }) + script(text));
    expect(data.broken).toEqual([{ block: 2, reason }]);
    expect(data.blocks).toBe(2);
  });

  it.each([
    ['no @context', { '@type': 'Thing' }],
    ['no @type', { '@context': context, name: 'A' }],
    ['an entry of a list without @context', [{ '@context': context, '@type': 'Thing' }, { '@type': 'Thing' }]],
    ['an empty list', []],
    ['an @id that no block types', { '@context': context, '@id': '#x', name: 'A' }],
    ['only an @id', { '@context': context, '@id': '#x' }],
  ])('calls a block with %s bare', (_name, value) => {
    expect(read(ld(value)).bare).toEqual([1]);
  });

  it('lists the bare blocks in order', () => {
    const data = read(ld({ '@context': context, name: 'A' }) + ld({ '@type': 'Thing' }));
    expect(data.bare).toEqual([1, 2]);
  });

  it('does not fail on 200,000 nested lists', () => {
    const data = read(script(`${'['.repeat(200_000)}${']'.repeat(200_000)}`));
    expect(data.broken).toEqual([]);
  });

  it('visits at most 10,000 nodes of a page', () => {
    const many = Array.from({ length: 10_001 }, () => ({ '@type': 'Thing' }));
    expect(read(ld(many)).entities.length).toBe(10_000);
  });
});

describe('microdata and RDFa', () => {
  it('lists the types of itemtype', () => {
    const root = parseHtml('<div itemscope itemtype="https://schema.org/Product http://schema.org/Car">'
      + '<div hidden itemtype="https://schema.org/Offer">');
    expect(microdataTypes(root)).toEqual(new Set(['Product', 'Car', 'Offer']));
  });

  it('lists the types of typeof', () => {
    const root = parseHtml('<div vocab="https://schema.org/" typeof="FAQPage"><p typeof="schema:Question sioc:Item">');
    expect(rdfaTypes(root)).toEqual(new Set(['FAQPage', 'Question', 'sioc:Item']));
  });

  it.each([
    ['<meta itemprop="name" content=" A ">', 'A'],
    ['<a itemprop="url name" href="/x">y</a>', '/x'],
    ['<img itemprop="name" src="/i.png">', '/i.png'],
    ['<time itemprop="name" datetime="2026-01-01">then</time>', '2026-01-01'],
    ['<data itemprop="name" value="7">seven</data>', '7'],
    ['<span itemprop="name"> A <b>B</b> </span><span itemprop="name">C</span>', 'A B'],
    ['<span itemprop="name"></span>', null],
    ['<span itemprop="names">A</span>', null],
  ])('reads the value of %s', (html, value) => {
    expect(microdataValue(parseHtml(html), 'name')).toBe(value);
  });
});

describe('nameOf', () => {
  const data = read(ld({ '@context': context, '@graph': [
    { '@type': 'Person', '@id': '#me', name: 'Ada' }, { '@type': 'Person', '@id': '#none' },
    { '@type': 'Person', '@id': '#loop', name: { '@id': '#loop' } },
    { '@type': 'Person', name: 'Without an @id' },
  ] }));

  it.each<[unknown, string | null]>([
    [' Ada ', 'Ada'],
    ['', null],
    [['Ada', 'Bo'], 'Ada'],
    [[], null],
    [{ name: 'Bo' }, 'Bo'],
    [{ name: [{ '@value': 'Bo' }] }, 'Bo'],
    [{ '@id': 'https://a.test/post#me' }, 'Ada'],
    [{ '@id': 'https://a.test/post#none' }, null],
    [{ '@id': 'https://a.test/post#other' }, null],
    [{ '@id': 'https://a.test/post#loop' }, null],
    [{}, null],
    [7, null],
    [undefined, null],
  ])('names %j', (value, name) => {
    expect(nameOf(value, data)).toBe(name);
  });
});

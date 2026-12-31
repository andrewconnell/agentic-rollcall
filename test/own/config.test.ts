import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../../src/catalog.ts';
import { parseOwnConfig } from '../../src/own/config.ts';

const catalog = loadCatalog();
const [first, second] = catalog.rules.map((rule) => rule.id) as [string, string];
const read = (content: string) => parseOwnConfig('r.yml', content, catalog);
const SITE = 'site: https://a.test\n';

describe('parseOwnConfig', () => {
  it('gives every key of a full file, with relative entries resolved against the site', () => {
    expect(read(`
site: https://A.test
profiles: [ecommerce, content, ecommerce]
dns: [a.test, docs.a.test]
pages:
  list: [/, pricing, https://a.test/blog/x]
  sitemap:
    url: /sitemap.xml
    include: ["/blog/**", "/^\\\\/docs\\\\//"]
    exclude: ["/tag/**"]
    sample: 50
exclude:
  - rule: ${first}
    reason: On purpose.
  - rule: ${second}
    reason: Also on purpose.
max-pages: 500
addons:
  ahrefs:
    project: 1234567
`)).toEqual({
      site: 'https://a.test/',
      profiles: ['content', 'ecommerce'],
      dns: ['a.test', 'docs.a.test'],
      pages: {
        list: ['https://a.test/', 'https://a.test/pricing', 'https://a.test/blog/x'],
        sitemap: {
          url: 'https://a.test/sitemap.xml',
          include: ['/blog/**', '/^\\/docs\\//'],
          exclude: ['/tag/**'],
          sample: 50,
        },
      },
      exclude: [{ rule: first, reason: 'On purpose.' }, { rule: second, reason: 'Also on purpose.' }],
      maxPages: 500,
      addons: { ahrefs: { project: 1234567 } },
    });
  });

  it('leaves every key that is not given empty', () => {
    expect(read('{}')).toEqual({
      site: null, profiles: null, dns: null, pages: null, exclude: [], addons: {}, maxPages: null,
    });
  });

  it('names no add-on with an empty mapping', () => {
    expect(read('addons: {}').addons).toEqual({});
  });

  it.each(['https://cdn.test/s.xml', 'http://a.test/s.xml'])('takes a sitemap on another origin: %s', (url) => {
    expect(read(`${SITE}pages: { sitemap: { url: "${url}" } }`).pages!.sitemap!.url).toBe(url);
  });

  it('fills the lists that pages and sitemap leave out', () => {
    expect(read(`${SITE}pages: {}`).pages).toEqual({ list: [], sitemap: null });
    expect(read(`${SITE}pages: { sitemap: { url: /s.xml } }`).pages).toEqual({
      list: [], sitemap: { url: 'https://a.test/s.xml', include: [], exclude: [], sample: null },
    });
  });

  it('keeps the host names of dns in ASCII and lower case', () => {
    const longest = `${'a.'.repeat(114)}aa`;
    expect(read(`dns: [münchen.example, WWW.a.test, ${longest}]`).dns)
      .toEqual(['xn--mnchen-3ya.example', 'www.a.test', longest]);
  });

  it('reads all among the profiles as no choice', () => {
    expect(read('profiles: [docs, all]').profiles).toBeNull();
  });

  it.each<[string, string, string]>([
    ['is not a mapping', '- a', ' is not a mapping'],
    ['is empty', '', ' is not a mapping'],
    ['has an unknown key', 'sites: x', ": unknown key 'sites'"],
    ...['key', 'token', 'api_key', 'apikey', 'secret', 'password', 'api-key', 'apiKey', 'API_KEY'].map((name): [string, string, string] => [
      `has the secret ${name} at the top`, `${SITE}${name}: Zq7Lw2Vb9Rt4Xc6Np8Ys`,
      `: '${name}' is not a key of this file; a secret goes in the environment`,
    ]),
    ['has an add-on at the top', 'ahrefs: { project: 1234567 }', ": 'ahrefs' belongs under 'addons'"],
    ["has an add-on's option at the top", 'addons:\nproject: 1234567', ": 'project' belongs under 'addons.ahrefs'"],
    ...['sk-live-abcdef123456: 1', 'thing: sk-live-abcdef123456', 'thing: ahkZqLwVbRtXcNpYsMdKfGhJ'].map((line): [string, string, string] => [
      `has at the top the line ${line}`, `${SITE}dns: [a.test]\n${line}`,
      ': member 3 is not known; the known ones are: site, profiles, dns, pages, exclude, max-pages, addons',
    ]),
    ['has an unknown key with an ordinary value', 'site-url: https://example.com/2026/a-page', ": unknown key 'site-url'"],
    ['has an unknown key of several words', 'maximum-pages-of-a-run: 5', ": unknown key 'maximum-pages-of-a-run'"],
    ['has a site that is not text', 'site: 1', ": 'site' must be an http or https origin, such as https://example.com"],
    ['has a site that is no URL', 'site: a.test', ": 'site' must be an http or https origin, such as https://example.com"],
    ['has a site of another scheme', 'site: ftp://a.test', ": 'site' must be an http or https origin, such as https://example.com"],
    ['has a site with a path', 'site: https://a.test/docs', ": 'site' must be an http or https origin, such as https://example.com"],
    ['has a site with a query', 'site: https://a.test/?q', ": 'site' must be an http or https origin, such as https://example.com"],
    ['has a site with a fragment', 'site: "https://a.test/#f"', ": 'site' must be an http or https origin, such as https://example.com"],
    ['has a site with credentials', 'site: https://u:p@a.test', ": 'site' carries credentials, which a scan would publish; remove them"],
    ['has a site with a user name', 'site: https://u@a.test', ": 'site' carries credentials, which a scan would publish; remove them"],
    ['has profiles that are not a list', 'profiles: docs', ": 'profiles' must be a list of profiles"],
    ['has an empty list of profiles', 'profiles: []', ": 'profiles' must be a list of profiles"],
    ['has a profile that is not text', 'profiles: [1]', ": 'profiles' must be a list of profiles"],
    ['has an unknown profile', 'profiles: [shop]', ": unknown profile 'shop', use content, docs, ecommerce, app, all"],
    ['has a profile that looks like a secret', 'profiles: [docs, sk-live-abcdef123456]', ": 'profiles' entry 2: unknown profile, use content, docs, ecommerce, app, all"],
    ['excludes a rule that looks like a secret', `exclude: [{ rule: ${first}, reason: x }, { rule: Zq7Lw2Vb9Rt4Xc6Np8Ys, reason: x }]`, ": 'exclude' entry 2: unknown rule"],
    ['has an unknown profile that is not plain', 'profiles: ["a b"]', ': unknown profile, use content, docs, ecommerce, app, all'],
    ['has dns that is not a list', 'dns: a.test', ": 'dns' must be a list of host names"],
    ['has an empty dns list', 'dns: []', ": 'dns' must be a list of host names"],
    ...['https://a.test', '//a.test', 'a.test/x', 'a.test:53', 'a.test?', 'me@a.test', '127.0.0.1', '"2130706433"', '"[::1]"',
      'a b', 'a..b', '.a.test', '"*.a.test"', 'a!b.test', `${'a'.repeat(64)}.test`, `${'a.'.repeat(115)}a`].map((entry): [string, string, string] => [
      `has the dns entry ${entry}`, `dns: [a.test, ${entry}]`,
      ": 'dns' entry 2 must be a host name, such as example.com",
    ]),
    ['has a dns entry that is not text', 'dns: [1]', ": 'dns' must be a list of host names"],
    ['has pages that are not a mapping', `${SITE}pages: [/]`, ": 'pages' must be a mapping"],
    ['has an unknown key under pages', `${SITE}pages: { lists: [] }`, ": 'pages': unknown key 'lists'"],
    ['has pages and no site', 'pages: { list: [/] }', ": 'pages' needs 'site'"],
    ['has a list that is not a list', `${SITE}pages: { list: / }`, ": 'pages.list' must be a list of URLs or paths"],
    ['has a list entry that is not text', `${SITE}pages: { list: [1] }`, ": 'pages.list' must be a list of URLs or paths"],
    ['has a list entry on another origin', `${SITE}pages: { list: [/, "https://b.test/x"] }`, ": entry 2 of 'pages.list' is not on the origin of 'site'"],
    ['has a list entry of another scheme', `${SITE}pages: { list: ["http://a.test/"] }`, ": entry 1 of 'pages.list' is not on the origin of 'site'"],
    ['has a list entry that is no URL', `${SITE}pages: { list: ["http://["] }`, ": entry 1 of 'pages.list' is not on the origin of 'site'"],
    ['has a list entry with credentials', `${SITE}pages: { list: ["https://u:p@a.test/"] }`, ": entry 1 of 'pages.list' carries credentials, which a scan would publish; remove them"],
    ['has a sitemap that is not a mapping', `${SITE}pages: { sitemap: /s.xml }`, ": 'pages.sitemap' must be a mapping"],
    ['has an unknown key under sitemap', `${SITE}pages: { sitemap: { url: /s, filter: x } }`, ": 'pages.sitemap': unknown key 'filter'"],
    ...[
      ['pages', 'pages: { list: [/], sk-live-abcdef123456: 1 }', "'pages'", 2, 'list, sitemap'],
      ['pages.sitemap', 'pages: { sitemap: { ahkZqLwVbRtXcNpYsMdKfGhJ: /s } }', "'pages.sitemap'", 1, 'url, include, exclude, sample'],
      ['an exclusion', `exclude: [{ rule: ${first}, reason: x, sk-live-abcdef123456: }]`, "'exclude' entry 1", 3, 'rule, reason'],
    ].map(([section, line, where, at, known]): [string, string, string] => [
      `has a name that looks like a secret under ${section}`, `${SITE}${line}`,
      `: ${where}: member ${at} is not known; the known ones are: ${known}`,
    ]),
    ['has an unknown key of several words under pages', `${SITE}pages: { list-of-all-the-pages: [] }`, ": 'pages': unknown key 'list-of-all-the-pages'"],
    ['has a sitemap without a url', `${SITE}pages: { sitemap: {} }`, ": 'pages.sitemap.url' must be a URL or a path"],
    ['has a sitemap url of another scheme', `${SITE}pages: { sitemap: { url: "ftp://b.test/s" } }`, ": 'pages.sitemap.url' must be an http or https URL or a path"],
    ['has a sitemap url that is no URL', `${SITE}pages: { sitemap: { url: "http://[" } }`, ": 'pages.sitemap.url' must be an http or https URL or a path"],
    ['has a sitemap url with credentials', `${SITE}pages: { sitemap: { url: "https://u:SECRET@b.test/s" } }`, ": 'pages.sitemap.url' carries credentials, which a scan would publish; remove them"],
    ['has an include that is not a list', `${SITE}pages: { sitemap: { url: /s, include: x } }`, ": 'pages.sitemap.include' must be a list of patterns"],
    ['has an exclude pattern that is not text', `${SITE}pages: { sitemap: { url: /s, exclude: [1] } }`, ": 'pages.sitemap.exclude' must be a list of patterns"],
    ['has a pattern that does not compile', `${SITE}pages: { sitemap: { url: /s, include: [/a, "/(SECRET/"] } }`, ": entry 2 of 'pages.sitemap.include' is not a valid regular expression"],
    ['has a sample of zero', `${SITE}pages: { sitemap: { url: /s, sample: 0 } }`, ": 'pages.sitemap.sample' must be a positive integer"],
    ['has a sample that is not whole', `${SITE}pages: { sitemap: { url: /s, sample: 1.5 } }`, ": 'pages.sitemap.sample' must be a positive integer"],
    ['has a max-pages that is text', 'max-pages: "5"', ": 'max-pages' must be a positive integer"],
    ['has a negative max-pages', 'max-pages: -1', ": 'max-pages' must be a positive integer"],
    ['has an exclude that is not a list', 'exclude: x', ": 'exclude' must be a list of rules with reasons"],
    ['has an exclusion that is not a mapping', 'exclude: [x]', ": 'exclude' entry 1 is not a mapping"],
    ['has an unknown key in an exclusion', `exclude: [{ rule: ${first}, why: x }]`, ": 'exclude' entry 1: unknown key 'why'"],
    ['has an exclusion without a rule', 'exclude: [{ reason: x }]', ": 'exclude' entry 1: 'rule' must be a rule id"],
    ['excludes an unknown rule', 'exclude: [{ rule: no-such-rule, reason: x }]', ": 'exclude' entry 1: unknown rule 'no-such-rule'"],
    ['excludes a rule twice', `exclude: [{ rule: ${first}, reason: a }, { rule: ${first}, reason: b }]`, `: 'exclude' entry 2: rule '${first}' is listed twice`],
    ['has an empty reason', `exclude: [{ rule: ${first}, reason: "  " }]`, `: 'exclude' entry 1 (${first}): 'reason' must be text that is not empty`],
    ['has addons that are a list', 'addons: [ahrefs]', ": 'addons' must be a mapping"],
    ['has addons without a value', 'addons:', ": 'addons' must be a mapping"],
    ['has a key in place of the addons', 'addons: test-key-0000', ": 'addons' must be a mapping"],
    ['has an unknown add-on', 'addons: { semrush: { project: 1 } }', ": 'addons' has a member that is not known; the known ones are: ahrefs"],
    ['has an unknown add-on that is not plain', 'addons: { "a b": {} }', ": 'addons' has a member that is not known; the known ones are: ahrefs"],
    ['has an add-on named as a member of every object', 'addons: { constructor: {} }', ": 'addons' has a member that is not known; the known ones are: ahrefs"],
    ['has a secret as the name of an add-on', 'addons: { test-key-0000: }', ": 'addons' has a member that is not known; the known ones are: ahrefs"],
    ['has ahrefs without a value', 'addons: { ahrefs: }', ": 'addons.ahrefs' must be a mapping"],
    ['has a key in place of the options', 'addons: { ahrefs: test-key-0000 }', ": 'addons.ahrefs' must be a mapping"],
    ['has a project that is text', 'addons: { ahrefs: { project: test-key-0000 } }', ": 'addons.ahrefs.project' must be a positive integer"],
    ...['key', 'api-key', 'apiKey', 'token', 'secret', 'AHREFS_API_KEY', 'test-key-0000'].map((name): [string, string, string] => [
      `has the secret ${name} under an add-on`, `addons: { ahrefs: { project: 1234567, ${name}: test-key-0000 } }`,
      `: 'addons.ahrefs' has a member that is not known; the known ones are: project`,
    ]),
  ])('throws when the file %s', (_name, content, expected) => {
    expect(() => read(content)).toThrow(new Error(`config: r.yml${expected}`));
  });

  it('gives the position of bad YAML and quotes nothing of the file', () => {
    expect(() => read('site: a\nSECRET: b: c'))
      .toThrow(new Error('config: r.yml is not valid YAML (line 2, column 9)'));
  });
});

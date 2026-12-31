import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { loadCatalog } from '../src/catalog.ts';
import { parseInputs } from '../src/inputs.ts';

const RAW = { urls: 'https://a.test/', scanners: '', failOn: '', outputDir: '', afdocsConfig: '', acceptFile: '', config: '', profile: '' };
const parse = (over: Partial<typeof RAW>, log: (line: string) => void = () => {}) =>
  parseInputs({ ...RAW, ...over }, log);
const urls = (count: number) => Array.from({ length: count }, (_, i) => `https://a.test/${i}`).join('\n');

const CONFIG = fileURLToPath(new URL('./fixtures/afdocs/config.yml', import.meta.url));

describe('parseInputs', () => {
  it('splits on newlines and commas, keeps the first as primary and drops duplicates', () => {
    expect(parse({ urls: 'https://a.test/\r\nhttps://a.test/b/, https://A.test/,\n' }).urls)
      .toEqual(['https://a.test/', 'https://a.test/b/']);
  });

  it('fills the defaults for empty inputs', () => {
    expect(parse({})).toEqual({
      urls: ['https://a.test/'],
      scanners: ['isitagentready', 'isagentready', 'afdocs'],
      failOn: 'none',
      outputDir: 'agentic-rollcall',
      afdocsConfig: null,
      acceptList: null,
      own: null,
    });
  });

  it('keeps what is given, with the scanners once each in the fixed order', () => {
    expect(parse({
      scanners: ' afdocs, isagentready ,afdocs', failOn: 'fail', outputDir: ' out ', afdocsConfig: ` ${CONFIG} `,
    })).toMatchObject({
      scanners: ['isagentready', 'afdocs'], failOn: 'fail', outputDir: 'out', afdocsConfig: { pages: expect.any(Array) },
    });
  });

  it.each(['', ' \n , '])('throws on no URLs (%j)', (value) => {
    expect(() => parse({ urls: value })).toThrow('urls: give at least one URL');
  });

  it.each([
    'ftp://a.test/',
    'not a url',
    'http://localhost:1313/',
    'http://LOCALHOST./',
    'http://app.localhost/',
    'http://printer.local/',
    'http://db.internal/',
    'http://127.0.0.1/',
    'http://0x7f.1/',
    'http://10.0.0.5/',
    'http://172.16.0.1/',
    'http://172.31.255.255/',
    'http://192.168.1.1/',
    'http://169.254.169.254/',
    'http://0.0.0.0/',
    'http://[::1]/',
    'http://[fc00::1]/',
    'http://[fdab::1]/',
    'http://[fe80::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[::]/',
    'http://[::127.0.0.1]/',
    'http://[::10.0.0.5]/',
    'http://[::192.168.1.1]/',
    'http://localhost../',
    'http://127.0.0.1../',
    'http://db.internal.../',
  ])('throws naming %s', (entry) => {
    expect(() => parse({ urls: entry })).toThrow(`'${entry}'`);
  });

  it.each([
    'http://172.32.0.1/', 'http://11.0.0.1/', 'http://[2001:db8::1]/', 'http://local.test/',
    'http://[::808:808]/',
    'http://mylocalhost.test/',
  ])('accepts the public %s', (entry) => {
    expect(parse({ urls: entry }).urls).toEqual([entry]);
  });

  it.each(['http://localhost:1313/', 'http://127.0.0.1/', 'http://10.0.0.5/', 'http://[::1]/'])(
    'accepts %s when only afdocs runs',
    (entry) => {
      expect(parse({ urls: entry, scanners: 'afdocs' }).urls).toEqual([entry]);
    },
  );

  it('still wants a web address when only afdocs runs', () => {
    expect(() => parse({ urls: 'file:///etc/hosts', scanners: 'afdocs' })).toThrow("'file:///etc/hosts'");
  });

  function message(entry: string, scanners = ''): string {
    try {
      parse({ urls: entry, scanners });
    } catch (error) {
      return (error as Error).message;
    }
    throw new Error(`accepted ${entry}`);
  }

  it.each(['', 'afdocs'])('rejects credentials without echoing them (scanners: %j)', (scanners) => {
    for (const entry of ['https://user:secret@a.test/', 'https://user@a.test/', 'https://:secret@a.test/']) {
      const text = message(entry, scanners);
      expect(text).toContain('urls: entry 1 carries credentials');
      expect(text).not.toMatch(/secret|user/);
    }
  });

  it.each([
    'ftp://user:secret@a.test/',
    'http://user:secret@127.0.0.1/',
    'https://user:secret@',
    'https://user:secret@a.test:port/',
    'https://user:sec@ret@[/',
    'user:secret@a.test',
    'https://user:se/cret@a.test/',
    'https://user:pa,ss@a.test/',
    'user:pa,ss@a.test',
    'https://user:12,34@a.test/',
    'https://a.test/,https://user:12,34@a.test/',
    'https://user:se\rcret@[/',
  ])('keeps the credentials out of the error for %s', (entry) => {
    expect(message(entry)).not.toMatch(/sec|ret@|cret|user|pa,|ss@|12,|34@/);
  });

  it('names a bad entry by its position when the value holds an @', () => {
    expect(message('https://a.test/,https://user:pa,ss@a.test/'))
      .toBe('urls: entry 2 is not an http or https URL');
  });

  it('keeps a password with an @ and a comma out of the credentials error', () => {
    const text = message('https://user:p@ssw0rd,x@a.test/');

    expect(text).toContain('urls: entry 1 carries credentials');
    expect(text).not.toMatch(/ssw0rd|user/);
  });

  it('accepts an @ outside the userinfo', () => {
    expect(parse({ urls: 'https://a.test/@me?to=a@b' }).urls).toEqual(['https://a.test/@me?to=a@b']);
  });

  it('takes 10 URLs and no more', () => {
    expect(parse({ urls: urls(10) }).urls).toHaveLength(10);
    expect(() => parse({ urls: urls(11) })).toThrow('at most 10');
  });

  it.each(['https://b.test/', 'https://a.test:8443/'])('throws on a second host: %s', (entry) => {
    expect(() => parse({ urls: `https://a.test/\n${entry}` }))
      .toThrow(new RegExp(`all URLs must share one host.*${entry}`));
  });

  it('keeps the own scanner out of the default, and takes it when named', () => {
    expect(parse({ scanners: '' }).scanners).toEqual(['isitagentready', 'isagentready', 'afdocs']);
    expect(parse({ scanners: 'rollcall, afdocs' }).scanners).toEqual(['afdocs', 'rollcall']);
  });

  it('throws naming an unknown scanner', () => {
    expect(() => parse({ scanners: 'afdocs, nope' })).toThrow("unknown scanner 'nope'");
  });

  it('throws on a list of scanners with no names in it', () => {
    expect(() => parse({ scanners: ' , ' })).toThrow('scanners: name at least one');
  });

  it('throws on an unknown fail-on', () => {
    expect(() => parse({ failOn: 'warn' })).toThrow("fail-on must be none or fail, not 'warn'");
  });
});

describe('parseInputs: afdocs-config', () => {
  const dir = mkdtempSync(join(tmpdir(), 'inputs-test-'));
  const path = join(dir, 'config.yml');
  const read = (content: string, log?: (line: string) => void) => {
    writeFileSync(path, content);
    return parse({ afdocsConfig: path }, log).afdocsConfig;
  };
  afterAll(() => rmSync(dir, { recursive: true }));
  afterEach(() => vi.restoreAllMocks());

  it('gives the content of the file, and says nothing about known keys', () => {
    const log = vi.fn();

    expect(read([
      'url: https://a.test', 'checks: [a]', 'skipChecks: [b]', 'options: { maxLinksToTest: 5 }',
      'pages: [https://a.test/, { url: https://a.test/b, tag: b }]',
    ].join('\n'), log)).toEqual({
      url: 'https://a.test',
      checks: ['a'],
      skipChecks: ['b'],
      options: { maxLinksToTest: 5 },
      pages: ['https://a.test/', { url: 'https://a.test/b', tag: 'b' }],
    });
    expect(log).not.toHaveBeenCalled();
  });

  it('warns once about the keys it does not know', () => {
    const log = vi.fn();
    read('page: [a]\nskipChecks: [b]\noption: 1', log);

    expect(log).toHaveBeenCalledExactlyOnceWith(
      `afdocs-config: warning: ${path} has unknown keys, which are ignored: 'page', 'option'`,
    );
  });

  it.each([
    ['missing', 'missing.yml', 'no such file'],
    ['a folder', '.', 'EISDIR'],
  ])('throws when the file is %s', (_name, file, expected) => {
    const given = join(dir, file);

    expect(() => parse({ afdocsConfig: given }))
      .toThrow(`afdocs-config: cannot read ${given}: ${expected}`);
  });

  it('checks the file when afdocs does not run too', () => {
    expect(() => parse({ scanners: 'isagentready', afdocsConfig: join(dir, 'missing.yml') }))
      .toThrow('no such file');
  });

  it.each([
    ['is not a mapping', 'just text', 'is not a mapping'],
    ['is empty', '', 'is not a mapping'],
    ['has a url that is not text', 'url: 1', "'url'"],
    ['has options that are not a mapping', 'options: 1', "'options'"],
    ['has checks that are not a list', 'checks: a', "'checks'"],
    ['has skipChecks that are not texts', 'skipChecks: [1]', "'skipChecks'"],
    ['has pages that are not a list', 'pages: a', "'pages'"],
    ['has a page without a url', 'pages: [{ tag: a }]', "'pages'"],
    ['has a page whose tag is not text', 'pages: [{ url: a, tag: 1 }]', "'pages'"],
  ])('throws when the file %s', (_name, content, expected) => {
    expect(() => read(content)).toThrow(expected);
    expect(() => read(content)).toThrow(path);
  });

  it.each([
    ['a bad line', 'url: a\nMARKER: b: c', ' (line 2, column 9)'],
    ['an unknown alias, which has no position', 'url: *MARKER', ''],
  ])('names the place of %s and quotes nothing of the file', (_name, content, where) => {
    expect(() => read(content))
      .toThrow(new Error(`afdocs-config: ${path} is not valid YAML${where}`));
  });

  it('does not let the parser print a warning, which quotes the file', () => {
    const warned = [vi.spyOn(process, 'emitWarning'), vi.spyOn(console, 'warn')];
    warned.forEach((spy) => spy.mockImplementation(() => {}));
    read('url: !MARKER a');

    for (const spy of warned) expect(spy).not.toHaveBeenCalled();
  });
});

describe('parseInputs: accept-file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'inputs-accept-'));
  const path = join(dir, 'accept.yml');
  const rule = loadCatalog().rules[0]!.id;
  const read = (content: string) => {
    writeFileSync(path, content);
    return parse({ acceptFile: ` ${path} ` }).acceptList;
  };
  afterAll(() => rmSync(dir, { recursive: true }));

  it('gives the entries of the file', () => {
    expect(read(`accept:\n  - rule: ${rule}\n    reason: On purpose.`))
      .toEqual([{ rule, reason: 'On purpose.', pin: null }]);
  });

  it('gives no list for a blank value', () => {
    expect(parse({ acceptFile: '  ' }).acceptList).toBeNull();
  });

  it('throws when the file is missing', () => {
    const given = join(dir, 'missing.yml');

    expect(() => parse({ acceptFile: given }))
      .toThrow(`accept-file: cannot read ${given}: no such file`);
  });

  it('checks the rule ids against the bundled catalog', () => {
    expect(() => read('accept: [{ rule: no-such-rule, reason: x }]'))
      .toThrow("unknown rule 'no-such-rule'");
  });
});

describe('parseInputs: the own scanner', () => {
  const dir = mkdtempSync(join(tmpdir(), 'inputs-own-'));
  const path = join(dir, 'rollcall.yml');
  const file = (content: string): string => {
    writeFileSync(path, content);
    return ` ${path} `;
  };
  const own = (over: Partial<typeof RAW> = {}) => parse({ scanners: 'rollcall', ...over });
  const FULL = [
    'site: https://a.test', 'profiles: [docs]', 'dns: [docs.a.test]',
    'pages: { list: [/x], sitemap: { url: /sitemap.xml } }', 'max-pages: 7',
  ].join('\n');
  afterAll(() => rmSync(dir, { recursive: true }));

  it('takes the site and the defaults from the URLs when there is no file', () => {
    const options = own({ urls: 'https://a.test/b,https://a.test/c' });

    expect(options.urls).toEqual(['https://a.test/b', 'https://a.test/c']);
    expect(options.own).toEqual({
      site: 'https://a.test/',
      profiles: 'all',
      dns: ['a.test'],
      pages: { list: ['https://a.test/b', 'https://a.test/c'], sitemap: null },
      exclude: [],
      addons: {},
      maxPages: 200,
      local: false,
    });
  });

  it.each(['rollcall', 'afdocs, rollcall'])('accepts a local URL with scanners: %s', (scanners) => {
    const options = parse({ scanners, urls: 'http://localhost:1313/a' });

    expect(options.own).toMatchObject({ site: 'http://localhost:1313/', dns: ['localhost'], local: true });
  });

  it('refuses a local URL when a hosted scanner is named too', () => {
    expect(() => parse({ scanners: 'rollcall,isagentready', urls: 'http://localhost/' })).toThrow(
      "urls: 'http://localhost/' is a private or local address, which the hosted scanners "
      + 'cannot reach; run it with scanners: afdocs or rollcall',
    );
  });

  it('refuses a config file without the own scanner', () => {
    expect(() => parse({ config: file(FULL) })).toThrow('config: needs scanners to include rollcall');
  });

  it('refuses a profile without the own scanner', () => {
    expect(() => parse({ profile: 'docs' })).toThrow('profile: needs scanners to include rollcall');
  });

  it('takes the site and the pages from the file when no URL is given', () => {
    const options = own({ urls: '', config: file(FULL) });

    expect(options.urls).toEqual(['https://a.test/']);
    expect(options.own).toEqual({
      site: 'https://a.test/',
      profiles: ['docs'],
      dns: ['docs.a.test'],
      pages: {
        list: ['https://a.test/x'],
        sitemap: { url: 'https://a.test/sitemap.xml', include: [], exclude: [], sample: null },
      },
      exclude: [],
      addons: {},
      maxPages: 7,
      local: false,
    });
  });

  it.each(['', 'https://a.test/changed'])('takes the add-ons from the file, with the URLs %j', (given) => {
    const config = file(`${FULL}\naddons: { ahrefs: { project: 1234567 } }`);
    expect(own({ urls: given, config }).own!.addons).toEqual({ ahrefs: { project: 1234567 } });
  });

  it('refuses an unknown add-on', () => {
    expect(() => own({ config: file('addons: { other: {} }') })).toThrow("'addons' has a member that is not known; the known ones are: ahrefs");
  });

  it('has no page of its own to add when the file names the site alone', () => {
    expect(own({ urls: '', config: file('site: https://a.test') }).own!.pages)
      .toEqual({ list: [], sitemap: null });
  });

  it("puts the URLs in place of the file's pages", () => {
    const options = own({ urls: 'https://a.test/changed', config: file(FULL) });

    expect(options.urls).toEqual(['https://a.test/changed']);
    expect(options.own!.pages).toEqual({ list: ['https://a.test/changed'], sitemap: null });
  });

  it('takes more than 10 URLs, unless another scanner runs', () => {
    expect(own({ urls: urls(25) }).urls).toHaveLength(25);
    expect(() => parse({ scanners: 'rollcall,afdocs', urls: urls(11) })).toThrow('urls: at most 10, not 11');
  });

  it('wants a URL when another scanner runs, whatever the file says', () => {
    expect(() => parse({ scanners: 'rollcall,afdocs', urls: '', config: file(FULL) }))
      .toThrow('urls: give at least one URL');
  });

  it.each(['https://b.test/', 'http://a.test/'])("refuses %s, which is not on the file's site", (entry) => {
    expect(() => own({ urls: entry, config: file(FULL) }))
      .toThrow(`urls: '${entry}' is not on https://a.test/`);
  });

  it('refuses a second origin when the first URL gives the site', () => {
    expect(() => own({ urls: 'https://a.test/,http://a.test/b' }))
      .toThrow("urls: 'http://a.test/b' is not on https://a.test/");
  });

  it('names a URL off the site by its position when the value holds an @', () => {
    expect(() => own({ urls: 'https://b.test/@me', config: file(FULL) }))
      .toThrow('urls: entry 1 is not on https://a.test/');
  });

  it('does not name the first origin when a URL off it could be part of a password', () => {
    expect(() => own({ urls: 'https://a.test/,https://b.test/@me' }))
      .toThrow(new Error('urls: entry 2 is not on the origin of the first'));
  });

  it.each([null, 'dns: [a.test]'])('wants a URL or a site, with the file %j', (content) => {
    const config = content === null ? '' : file(content);

    expect(() => own({ urls: '', config })).toThrow('urls: give at least one URL');
  });

  it("puts the profile input over the file's profiles", () => {
    expect(own({ config: file(FULL), profile: ' ecommerce, content ' }).own!.profiles)
      .toEqual(['content', 'ecommerce']);
  });

  it.each(['all', 'docs,all'])('reads profile: %s as all', (profile) => {
    expect(own({ config: file(FULL), profile }).own!.profiles).toBe('all');
  });

  it('runs all profiles when neither names one', () => {
    expect(own({ config: file('site: https://a.test') }).own!.profiles).toBe('all');
  });

  it.each([
    ['shop', "profile: unknown profile 'shop', use content, docs, ecommerce, app, all"],
    ['all,shop', "profile: unknown profile 'shop', use content, docs, ecommerce, app, all"],
    [' , ', 'profile: name at least one'],
  ])('throws on profile: %j', (profile, message) => {
    expect(() => own({ profile })).toThrow(new Error(message));
  });

  it('throws when the file is missing', () => {
    const given = join(dir, 'missing.yml');

    expect(() => own({ config: given })).toThrow(`config: cannot read ${given}: no such file`);
  });
});

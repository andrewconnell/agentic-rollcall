import { describe, expect, it } from 'vitest';
import { findingFrom, NotReadError, readAddress, readFile, readSitemap, readWhole, type Address } from '../../src/own/files.ts';
import { context, HUGE, SITE, type Canned, type World } from '../rules/context.ts';

const OK = { body: 'there' };
const read = (address: string, how: Address, files: Record<string, Canned>, world: World = {}) => {
  const { ctx, asked } = context(files, [SITE], world);
  return { answer: readAddress(ctx, address, how), asked };
};

describe('readAddress', () => {
  it('gives the answer, whatever its status, with each redirect', async () => {
    await expect(read('/a', {}, {}).answer).resolves.toMatchObject({ url: `${SITE}a`, status: 404, redirects: [] });
    await expect(read('/a', {}, { '/a': { to: '/b' }, '/b': { to: 'https://b.test/c' }, 'https://b.test/c': OK }).answer).resolves.toMatchObject({
      url: `${SITE}a`, finalUrl: 'https://b.test/c', status: 200, body: 'there',
      redirects: [{ from: `${SITE}a`, to: `${SITE}b`, status: 302 }, { from: `${SITE}b`, to: 'https://b.test/c', status: 302 }],
    });
  });

  // what must never be sent, each with where it comes from
  it.each<[string, string, Address, Record<string, Canned>, string]>([
    ['a named file that redirects to an act', '/card', {}, { '/card': { to: '/logout?now=1' } }, '/logout?now=1'],
    ['one that redirects to an act elsewhere', '/spec', {}, { '/spec': { to: 'https://bank.test/transfer?amount=5' } }, 'https://bank.test/transfer?amount=5'],
    ['one that does so at last', '/spec', {}, { '/spec': { to: '/v1/spec' }, '/v1/spec': { to: '/cart/add?id=1' } }, '/cart/add?id=1'],
    ['a guess that redirects elsewhere', '/robots.txt', { guessed: true }, { '/robots.txt': { to: 'https://b.test/x' } }, 'https://b.test/x'],
    ['a guess that redirects to its name in a folder of an act', '/robots.txt', { guessed: true }, { '/robots.txt': { to: '/logout/robots.txt' } }, '/logout/robots.txt'],
    ['a page that redirects to a sign-in', '/docs', { page: true }, { '/docs': { to: 'https://sso.a.test/x/auth?client_id=1' } }, 'https://sso.a.test/x/auth?client_id=1'],
    ['a file that redirects to the start of one', '/spec', {}, { '/spec': { to: 'https://b.test/x?client_id=1' } }, 'https://b.test/x?client_id=1'],
    ['a guess that redirects to an act of the site', '/robots.txt', { guessed: true }, { '/robots.txt': { to: '/logout' } }, '/logout'],
    ['a page that redirects to an act', '/docs', { page: true }, { '/docs': { to: '/account/logout' } }, '/account/logout'],
    ['a file that redirects to a private address', '/spec', {}, { '/spec': { to: 'http://10.0.0.1/' } }, 'http://10.0.0.1/'],
    ['a file that redirects to credentials', '/spec', {}, { '/spec': { to: 'https://u:p@b.test/' } }, 'https://u:p@b.test/'],
    ['a guess that redirects to what cannot be decoded', '/robots.txt', { guessed: true }, { '/robots.txt': { to: '/%zz' } }, '/%zz'],
    ['a file that redirects to no address', '/spec', {}, { '/spec': { to: 'http://[' } }, 'http://['],
  ])('does not follow %s', async (_, address, how, files, to) => {
    const { answer, asked } = read(address, how, files);
    const at = URL.canParse(to, SITE) ? new URL(to, SITE).href : to;
    await expect(answer).rejects.toThrow(NotReadError);
    await expect(answer).rejects.toThrow(`${new URL(address, SITE).href} redirects to ${at}, which was not followed: `);
    expect(asked).not.toContain(at);
    // a guess is compared with an address that does not exist
    expect(asked).toHaveLength(Object.keys(files).length + (how.guessed ? 1 : 0));
  });

  it.each(['/cart/add?id=1', '/logout', 'http://localhost:3000/', 'mailto:a@b.test', 'http://['])('does not ask %s, which a file names', async (address) => {
    const { answer, asked } = read(address, {}, {});
    await expect(answer).rejects.toThrow(' was not asked: ');
    await expect(answer).rejects.toThrow(NotReadError);
    expect(asked).toEqual([]);
  });

  it('follows 5 redirects and no sixth', async () => {
    const chain = (length: number) => Object.fromEntries(Array.from({ length }, (_, step) => [`/${step}`, { to: `/${step + 1}` }]));
    await expect(read('/0', {}, { ...chain(5), '/5': OK }).answer).resolves.toMatchObject({ body: 'there' });
    const { answer, asked } = read('/0', {}, { ...chain(6), '/6': OK });
    await expect(answer).rejects.toThrow('there are more than 5 redirects');
    expect(asked).toHaveLength(6);
  });

  it('follows a guess within the domain, and to the same file in any folder', async () => {
    for (const to of ['https://www.a.test/robots.txt', 'https://cdn.a.test/x', '/en/robots.txt', 'http://a.test/robots.txt']) {
      await expect(read('/robots.txt', { guessed: true }, { '/robots.txt': { to }, [to]: OK }).answer).resolves.toMatchObject({ body: 'there' });
    }
  });

  it('gives the redirect of a guess that is sent on as an address that does not exist, or to a sign-in', async () => {
    const guess = (files: Record<string, Canned>, rest?: Canned) => read('/robots.txt', { guessed: true }, files, rest === undefined ? {} : { rest });
    for (const to of ['/login', '/log-in/%C3%A9', '/login?next=/robots.txt', 'https://sso.b.test/realms/auth', '/account/start', 'https://b.test/x?client_id=1']) {
      const { answer, asked } = guess({ '/robots.txt': { to } });
      await expect(answer, to).resolves.toMatchObject({ url: `${SITE}robots.txt`, finalUrl: `${SITE}robots.txt`, status: 302 });
      expect(asked).toEqual([`${SITE}robots.txt`]);
    }
    await expect(guess({}, { to: 'https://b.test/start?from=1' }).answer).resolves.toMatchObject({ status: 302 });
    // the first redirect decides
    await expect(guess({ '/x': { to: '/subscribe/y' } }, { to: '/x' }).answer).resolves.toMatchObject({ status: 302, redirects: [{ to: `${SITE}x` }] });
    await expect(guess({ '/robots.txt': { to: 'https://b.test/robots.txt' } }, { to: 'https://b.test/start' }).answer).rejects.toThrow(NotReadError);
    await expect(guess({ '/robots.txt': { to: 'http://[' } }, { to: 'http://[' }).answer).rejects.toThrow(NotReadError);
    await expect(guess({ '/robots.txt': { to: 'https://b.test/x' } }, new Error('reset')).answer).rejects.toThrow(NotReadError);
  });

  it('asks a question of its own, whatever its words, also where it is sent on', async () => {
    const files = { '/ask?q=buy%20now': { to: '/en/ask?q=buy%20now' }, '/en/ask?q=buy%20now': OK };
    await expect(read('/ask?q=buy%20now', { guessed: true }, files).answer).resolves.toMatchObject({ body: 'there' });
    await expect(read('/ask?q=buy%20now', { guessed: true }, { '/ask?q=buy%20now': { to: '/ask?q=buy%20it' } }).answer).rejects.toThrow('holds "buy"');
  });

  it('reads a known file by its name, and the folders by their words', async () => {
    await expect(read('/s/cancel.md', { known: /^cancel\.md$/i }, { '/s/cancel.md': OK }).answer).resolves.toMatchObject({ body: 'there' });
  });

  it('counts a host that the fetcher refuses for not asked', async () => {
    const world = { addresses: { 'in.test': ['10.0.0.5'] } };
    await expect(read('https://in.test/x', {}, {}, world).answer).rejects
      .toThrow(new NotReadError('https://in.test/x was not asked: in.test resolves to a private or local address, which is not asked'));
    await expect(read('/x', {}, { '/x': { to: 'https://in.test/' } }, world).answer).rejects.toThrow('redirects to https://in.test/, which was not followed');
  });

  it('gives an error for a request that failed', async () => {
    const { answer } = read('/x', {}, { '/x': new Error('reset') });
    await expect(answer).rejects.toThrow('reset');
    await expect(answer).rejects.not.toThrow(NotReadError);
  });

  it('asks a host that the caller named', async () => {
    const { ctx } = context({}, [SITE], { addresses: {} });
    // the fetcher has its own list of these
    await expect(readAddress(ctx, 'http://localhost:3000/s.xml', { trusted: 'localhost:3000' })).rejects
      .toThrow('http://localhost:3000/s.xml was not asked: a private or local address is not asked');
  });
});

describe('readWhole', () => {
  it.each<[Canned, string]>([
    [{ status: 503 }, `${SITE}a answered 503`], [{ status: 429 }, `${SITE}a answered 429`], [HUGE, `${SITE}a is larger than 5 MB`],
  ])('throws where there is no answer to judge', async (answer, reason) => {
    await expect(readWhole(context({ '/a': answer }).ctx, '/a')).rejects.toThrow(reason);
  });

  it('asks for the media type named', async () => {
    const { ctx, sent } = context({ '/a.txt': OK });
    await readFile(ctx, '/a.txt', 'text/x');
    expect(sent[0]!.headers['accept']).toBe('text/x');
  });

  it('reads a sitemap by its name', async () => {
    const good = ['sitemap.xml', 'sitemap-orders.xml', 'sitemap_products_1.xml', 'product-sitemap2.xml', 'maps/list.xml'];
    const { ctx, asked } = context(Object.fromEntries(good.map((path) => [`/${path}`, OK])));
    for (const path of good) await expect(readSitemap(ctx, SITE + path)).resolves.toMatchObject({ body: 'there' });
    // on the site any words will do for a plain file, and elsewhere only in the name of a sitemap
    const plain = ['book-sitemap.xml', 'download-sitemap.xml', 'sitemaps/orders.xml', 'downloads/sitemap.xml', 'cart/add.xml', 'orders/pages.txt'];
    for (const path of plain) await expect(readSitemap(ctx, SITE + path), path).resolves.toMatchObject({ status: 404 });
    await expect(readSitemap(ctx, 'https://b.test/book-sitemap.xml')).resolves.toMatchObject({ status: 404 });
    for (const path of ['https://b.test/orders.xml', 'https://b.test/orders/sitemap.xml', 'https://a.test:8443/orders.xml']) {
      await expect(readSitemap(ctx, path), path).rejects.toThrow(NotReadError);
    }
    for (const path of ['cart/add;v=a.xml', 'cart%2fadd.xml', 'delete;sitemap', 'cart/sitemap.xml?x=1', 'transfer/sitemap?x=1']) {
      await expect(readSitemap(ctx, SITE + path), path).rejects.toThrow(NotReadError);
    }
    expect(asked).toHaveLength(good.length + plain.length + 1);
    const moved = context({ '/orders.xml': { to: '/logout/sitemap.xml' } });
    await expect(readSitemap(moved.ctx, `${SITE}orders.xml`)).rejects.toThrow('which was not followed');
    expect(moved.asked).toEqual([`${SITE}orders.xml`]);
  });
});

describe('findingFrom', () => {
  it('makes a skip of what was not read, also as the cause of another error', async () => {
    const error = new NotReadError('/a was not asked');
    await expect(findingFrom(async () => { throw error; })).resolves.toEqual({ status: 'skip', message: '/a was not asked' });
    await expect(findingFrom(async () => { throw new Error('/a was not asked', { cause: error }); })).resolves.toHaveProperty('status', 'skip');
  });

  it('leaves another error and a finding as they are', async () => {
    await expect(findingFrom(async () => { throw new Error('reset'); })).rejects.toThrow('reset');
    await expect(findingFrom(async () => { throw 'text'; })).rejects.toBe('text');
    await expect(findingFrom(async () => ({ status: 'pass', message: 'm' }))).resolves.toEqual({ status: 'pass', message: 'm' });
  });
});

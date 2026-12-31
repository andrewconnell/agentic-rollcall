import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned } from './context.ts';

const html = (body: string) => ({ body: `<!doctype html><html><body>${body}</body></html>`, type: 'text/html' });
const home = (links = '') => html(`<h1>Home</h1><p>We make tools.</p>${links}`);
const page = (text: string) => html(`<main><h1>Offer</h1><p>${text}</p></main>`);
const link = (href: string, text: string) => `<a href="${href}">${text}</a>`;
const PRICING = link('/pricing', 'Pricing');
const verdict = (files: Record<string, Canned>) => judge('pricing-page', files);
const pass = (at: string) => ({ status: 'pass', message: `${at} states prices` });

describe('pricing-page', () => {
  it.each([
    '$9 a month', 'ab 12,50 € pro Monat', 'EUR 5', '20 USD', '49 zł', '99 kr', 'R$ 30', '月額 1,200円', '每月 99元',
    '월 9,900원', '5万円',
  ])('takes %s for a price', async (price) => {
    await expect(verdict({ '/': home(PRICING), '/pricing': page(price) })).resolves.toEqual(pass(`${SITE}pricing`));
  });

  it.each([
    'Contact sales', 'Save 20% on 3 krakens', 'Costs in dollars', '<span hidden>$9</span>Ask us',
    '<span style="display:none">$9</span>Ask us', 'USDT 5',
  ])('warns of a pricing page with %s', async (words) => {
    await expect(verdict({ '/': home(PRICING), '/pricing': page(words) })).resolves.toEqual({
      status: 'warn', message: `${SITE}pricing has no amount with a currency in its text`,
    });
  });

  it.each([
    ['its text', link('/x', 'Our plans'), '/x'],
    ['the end of its address', link('/en/pricing.html', 'See more'), '/en/pricing.html'],
    ['German', link('/p', 'Preise'), '/p'],
    ['Japanese', link('/p', '料金プラン'), '/p'],
    ['plans and more', link('/p', 'Plans & Pricing'), '/p'],
    ['another origin', link('https://shop.b.test/p', 'Tarifs'), 'https://shop.b.test/p'],
  ])('finds the page by %s', async (_, links, at) => {
    await expect(verdict({ '/': home(links), [at]: page('$5') })).resolves.toEqual(pass(new URL(at, SITE).href));
  });

  it('takes the best link first, and the next when it disappoints', async () => {
    await expect(verdict({
      '/': home(link('/news', 'Pricing update') + link('/gone', 'Pricing') + link('/p', 'Prices')),
      '/news': page('We changed them'), '/p': page('$5'),
    })).resolves.toEqual(pass(`${SITE}p`));
  });

  it('keeps the best of two links to one page', async () => {
    await expect(verdict({ '/': home(link('/p', 'Prices rise') + link('/p', 'Prices')), '/p': { status: 404 } }))
      .resolves.toHaveProperty('status', 'fail');
  });

  it('tries the usual addresses', async () => {
    await expect(verdict({ '/': home(), '/plans': page('$5') })).resolves.toEqual(pass(`${SITE}plans`));
    await expect(verdict({ '/': home(PRICING.replace('/pricing', '/old')), '/pricing': page('$5') }))
      .resolves.toEqual(pass(`${SITE}pricing`));
  });

  it.each([404, 410])('fails a pricing link that answers %i', async (status) => {
    await expect(verdict({ '/': home(PRICING), '/pricing': { status } })).resolves.toEqual({
      status: 'fail', message: `the home page links to a pricing page, but ${SITE}pricing answered ${status}`,
    });
  });

  it.each([
    ['is refused', { status: 403 }, 'answered 403'],
    ['is a PDF', { body: '%PDF', type: 'application/pdf' }, 'is not an HTML page'],
    ['shows the home page', home(PRICING), 'shows the home page'],
  ])('warns when the page that is linked %s', async (_, answer, why) => {
    await expect(verdict({ '/': home(PRICING), '/pricing': answer })).resolves.toEqual({
      status: 'warn', message: `the home page links to a pricing page, but ${SITE}pricing ${why}`,
    });
  });

  it.each(['/cart', '/shop/Basket/', 'https://pay.b.test/checkout.php'])('warns of a store that links to %s', async (href) => {
    await expect(verdict({ '/': home(link(href, 'Buy')) })).resolves.toEqual({
      status: 'warn', message: `no pricing page was found, and the home page links to ${new URL(href, SITE).href}`,
    });
  });

  it.each([
    ['links nothing', home()],
    ['has plans for the weekend', home(link('/w', 'Plans for the weekend') + link('/x', 'Preisträger') + link('/x', 'Preisen'))],
    ['links a private address', home(link('http://127.0.0.1/pricing', 'Pricing'))],
  ])('skips a site that %s', async (_, front) => {
    await expect(verdict({ '/': front, '/w': page('$5'), '/x': page('$5') })).resolves.toEqual({
      status: 'skip', message: 'no pricing page, and no sign that the site sells something',
    });
  });

  it('warns when the prices are only in a section of the home page', async () => {
    const section = '<section id="pricing"><p>Pro $29/mo</p><a href="/signup">Buy now</a></section>';
    await expect(verdict({ '/': home(`<nav>${link('#pricing', 'Cost')}</nav>${section}`) })).resolves.toEqual({
      status: 'warn', message: 'no pricing page was found, and the home page has only a section for prices, #pricing',
    });
    await expect(verdict({ '/': home(link('#offer', 'Preise')) })).resolves.toHaveProperty('status', 'warn');
    await expect(verdict({ '/': home(link('#team', 'Team')) })).resolves.toHaveProperty('status', 'skip');
  });

  it('counts a guessed page without an amount only on a site that sells something', async () => {
    const strategy = page('Our strategy for the next five years');
    await expect(verdict({ '/': home(), '/plans': strategy })).resolves.toHaveProperty('status', 'skip');
    await expect(verdict({ '/': home(), '/pricing': strategy })).resolves.toHaveProperty('status', 'skip');
    for (const sign of [link('/cart', 'Buy'), link('#pricing', 'Pricing')]) {
      await expect(verdict({ '/': home(sign), '/plans': strategy })).resolves.toEqual({
        status: 'warn', message: `${SITE}plans has no amount with a currency in its text`,
      });
    }
  });

  it('only warns when a link that merely starts with a pricing word is gone', async () => {
    const at = '/blog/pricing-your-freelance-work';
    await expect(verdict({ '/': home(link(at, 'Pricing your freelance work')) })).resolves.toEqual({
      status: 'warn', message: `the home page links to a pricing page, but ${new URL(at, SITE).href} answered 404`,
    });
  });

  it('skips a site that answers every address alike', async () => {
    const shell = html('<div id="app"></div>');
    await expect(verdict({ '/': shell, '/pricing': shell, '/plans': shell })).resolves.toHaveProperty('status', 'skip');
    // one page that only an address led to is the page for a missing address too
    const soft = page('Nothing here, $5 off');
    await expect(verdict({
      '/': home(), '/pricing': soft, '/plans': soft, '/rollcall-missing-page-check-7f3a9c': soft,
    })).resolves.toHaveProperty('status', 'skip');
    const json = { body: '{"ok":true}', type: 'application/json' };
    await expect(verdict({ '/': json, '/pricing': json })).resolves.toEqual({
      status: 'skip', message: `${SITE} is not a web page`,
    });
  });

  it('gives no verdict on what it could not read', async () => {
    // the link that failed counts, whatever fails after it
    await expect(verdict({ '/': home(PRICING), '/pricing': { status: 503 }, '/plans': new Error('later') }))
      .rejects.toThrow('503');
    await expect(verdict({ '/': home(PRICING), '/pricing': { status: 503 } })).rejects.toThrow('503');
    await expect(verdict({ '/': home(PRICING + link('/p', 'Prices')), '/pricing': page('Ask'), '/p': new Error('boom') }))
      .rejects.toThrow('boom');
    await expect(verdict({ '/': home(), '/pricing': { status: 500 } })).rejects.toThrow('500');
    await expect(verdict({ '/': home(PRICING), '/pricing': page('Ask'), '/plans': { status: 500 } }))
      .resolves.toHaveProperty('status', 'warn');
    await expect(verdict({ '/': { status: 503 } })).rejects.toThrow('503');
  });
});

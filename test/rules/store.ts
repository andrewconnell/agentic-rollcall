// Canned answers for the checks of the agent-payment rules.
import { SITE, type Answer } from './context.ts';

export const json = (value: unknown, over: Answer = {}): Answer => ({
  body: JSON.stringify(value), type: 'application/json', ...over,
});

export const html = (body: string): Answer => ({
  body: `<!doctype html><html><body>${body}</body></html>`, type: 'text/html',
});

/** A home page with a product that has an offer, and a cart. */
export const STORE: Answer = html(
  '<script type="application/ld+json">{"@type":"Product","offers":{"@type":"Offer"}}</script><a href="/cart">Cart</a>',
);

/** How `storeSigns` names the signs of `STORE` at the site. */
export const SIGNS = `a product with an offer on ${SITE}, a cart on ${SITE}`;

/** A blog: a reviewed product, and a cart that belongs to another shop. */
export const BLOG: Answer = html(
  '<script type="application/ld+json">{"@type":"Product","offers":{"@type":"Offer"}}</script>'
  + '<a href="https://shop.example.com/cart">Buy it there</a>',
);

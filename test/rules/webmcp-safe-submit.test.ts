import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('webmcp-safe-submit', html);
const form = (attributes: string, inner = '') => `<form ${attributes}>${inner}</form>`;
const passed = { status: 'pass', message: 'no sensitive WebMCP form submits by itself' };

describe('webmcp-safe-submit', () => {
  it('skips a page with no tool form', async () => {
    await expect(run('<form></form>')).resolves.toEqual({
      status: 'skip', message: 'the page as served has no form with WebMCP attributes and a toolname',
    });
  });

  it.each(['', 'toolname=" "'])('skips a form that is no tool for want of a name %s', async (name) => {
    await expect(run(form(`${name} toolautosubmit`, '<input type="password">'))).resolves.toEqual({
      status: 'skip', message: 'the page as served has no form with WebMCP attributes and a toolname',
    });
  });

  it.each([
    form('toolname="delete_account"', '<input type="password">'),
    form('toolname="search-orders" toolautosubmit', '<input name="q"><button>Search</button>'),
    form('toolname="paymentStatus" toolautosubmit action="/payments"', '<button>Show payments</button>'),
    form('toolname="go" toolautosubmit action="//"'),
    form('toolname="1" toolautosubmit'),
  ])('passes %s', async (html) => {
    await expect(run(html)).resolves.toEqual(passed);
  });

  it.each(['delete', 'remove-item', 'pay', 'purchasePlan', 'buy_now', 'checkout', 'transfer.funds', 'withdraw'])(
    'fails one named %s', async (name) => {
      await expect(run(form(`toolname="${name}" toolautosubmit="false"`))).resolves.toEqual({
        status: 'fail', message: `the form "${name}" submits by itself, and its toolname says that it acts on money or removes something`,
      });
    });

  it.each(['<input type="password">', '<input autocomplete="shipping cc-number">'])('fails one with %s', async (input) => {
    await expect(run(form('toolname="go" toolautosubmit', input))).resolves.toEqual({
      status: 'fail', message: 'the form "go" submits by itself, and it has a password or payment card field',
    });
  });

  it.each([
    form('toolname="cart" toolautosubmit', '<button>Pay now</button>'),
    form('toolname="cart" toolautosubmit action="/cart/checkout.php?x=1#a"'),
    form('toolname="cart" toolautosubmit action="https://a.test/cart/delete/"'),
  ])('warns on a word only: %s', async (html) => {
    await expect(run(html)).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('the form "cart" submits by itself') as string,
    });
  });

  it('fails over an earlier warning', async () => {
    await expect(run(form('toolname="a" toolautosubmit', '<button>Delete</button>') + form('toolname="pay" toolautosubmit')))
      .resolves.toMatchObject({ status: 'fail' });
  });
});

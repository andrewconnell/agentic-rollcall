import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const judge = (html: string) => judgePage('tabbed-content-size', html);
const tabs = (...sizes: number[]): string =>
  `<div>${sizes.map((size) => `<div role="tabpanel" hidden>${'x'.repeat(size)}</div>`).join('')}</div>`;

describe('tabbed-content-size', () => {
  it.each([
    [50_000, 'pass'], [50_001, 'warn'], [100_000, 'warn'], [100_001, 'fail'],
  ])('judges %i characters in all panels as %s', async (size, status) => {
    await expect(judge(tabs(1000) + tabs(size - 1000))).resolves.toEqual({
      status, message: `the 2 panels of 2 groups of tabs and accordions hold ${size} characters in all`,
    });
  });

  it('counts accordions', async () => {
    await expect(judge(`<details>${'x'.repeat(60_000)}</details><details></details>`))
      .resolves.toMatchObject({ status: 'warn' });
  });

  it('does not take the slides of a carousel for tabs', async () => {
    const slide = `<div role="tabpanel" aria-roledescription="slide">${'x'.repeat(60_000)}</div>`;
    await expect(judge(`<div role="tablist"><i role="tab">1</i><i role="tab">2</i></div><div>${slide}${slide}</div>`))
      .resolves.toMatchObject({ status: 'skip' });
  });

  it('skips a page without tabs', async () => {
    await expect(judge('<p>a</p>')).resolves.toEqual({ status: 'skip', message: 'the page has no tabs or accordions' });
  });
});

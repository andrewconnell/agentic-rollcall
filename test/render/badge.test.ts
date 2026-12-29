import { describe, expect, it } from 'vitest';
import { renderBadge } from '../../src/render/badge.ts';
import { recorded } from './report-fixture.ts';
import type { Report, Tally } from '../../src/types.ts';

function badge(tally: Partial<Tally>): string {
  const report = recorded<Report>('report.json');
  return renderBadge({
    ...report,
    tally: { pass: 0, warn: 0, fail: 0, skip: 0, applicable: 0, ...tally },
  });
}

// Enough of XML for the badge: quoted attributes, nested tags, one root and
// no stray markup characters.
function assertXml(xml: string): void {
  const open: string[] = [];
  let roots = 0;
  const rest = xml.replace(
    /<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z:-]+="[^"<&]*")*)\s*(\/?)>/g,
    (_tag, closing: string, name: string, _attributes: string, empty: string) => {
      if (closing) expect(open.pop()).toBe(name);
      else {
        if (open.length === 0) roots += 1;
        if (!empty) open.push(name);
      }
      return '';
    },
  );
  expect(rest).not.toMatch(/[<>&]/);
  expect(open).toEqual([]);
  expect(roots).toBe(1);
}

describe('renderBadge', () => {
  it.each([
    ['a failure', { pass: 12, warn: 2, fail: 1, applicable: 15 }, '#e05d44', '12/15'],
    ['a warning only', { pass: 3, warn: 1, applicable: 4 }, '#dfb317', '3/4'],
    ['all passing', { pass: 4, applicable: 4 }, '#4c1', '4/4'],
    ['nothing applicable', { skip: 2 }, '#9f9f9f', 'n/a'],
  ])('shows %s', (_name, tally, color, value) => {
    const svg = badge(tally);

    assertXml(svg);
    expect(svg).toContain(`fill="${color}"`);
    expect(svg).toContain(`>${value}</text>`);
    expect(svg).toContain(`<title>agent ready: ${value}</title>`);
    expect(svg).toContain(`role="img" aria-label="agent ready: ${value}"`);
  });

  it('draws the remaining counts and leaves out the accepted ones', () => {
    const svg = badge({ pass: 4, applicable: 5, warn: 1, accepted: 3 });

    expect(svg).toContain('<title>agent ready: 4/5</title>');
    expect(svg).toBe(badge({ pass: 4, applicable: 5, warn: 1 }));
  });

  it('holds no scanner text and fetches nothing', () => {
    const report = recorded<Report>('report.json');
    const svg = renderBadge(report);
    const messages = [...report.rows, ...report.unmapped]
      .flatMap((row) => Object.values(row.cells).map((cell) => cell.message))
      .filter((message) => message !== '');

    expect(messages.length).toBeGreaterThan(0);
    for (const message of messages) expect(svg).not.toContain(message);
    expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', '')).not.toMatch(/http|href|url\(/);
  });

  it('is wide enough for its text', () => {
    const width = (svg: string) => Number(/ width="(\d+)"/.exec(svg)![1]);

    expect(width(badge({ pass: 100, applicable: 100 })))
      .toBeGreaterThan(width(badge({ pass: 1, applicable: 1 })));
  });

  it('draws the recorded report', async () => {
    await expect(renderBadge(recorded<Report>('report.json')))
      .toMatchFileSnapshot('./__snapshots__/badge.svg');
  });
});

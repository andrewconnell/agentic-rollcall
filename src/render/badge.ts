// The badge: a flat SVG built from the tally alone, so no scanner text can
// reach it, and it refers to nothing outside itself.
import type { Report, Tally } from '../types.ts';

const LABEL = 'agent ready';
const PADDING = 5;

// Approximate widths in Verdana at 11px of the characters a badge can hold.
const WIDTHS: Record<string, number> = {
  ' ': 4, '/': 5, a: 7, d: 7, e: 7, g: 7, n: 7, r: 5, t: 4, y: 7,
  0: 7, 1: 7, 2: 7, 3: 7, 4: 7, 5: 7, 6: 7, 7: 7, 8: 7, 9: 7,
};

function textWidth(text: string): number {
  return [...text].reduce((total, character) => total + WIDTHS[character]!, 0);
}

function color({ fail, warn, applicable }: Tally): string {
  if (applicable === 0) return '#9f9f9f';
  if (fail > 0) return '#e05d44';
  return warn > 0 ? '#dfb317' : '#4c1';
}

// `left` and `width` are the box the text is centred in
function words(text: string, left: number, width: number): string {
  return `<text x="${left + width / 2}" y="14" textLength="${textWidth(text)}">${text}</text>`;
}

export function renderBadge({ tally }: Report): string {
  const value = tally.applicable === 0 ? 'n/a' : `${tally.pass}/${tally.applicable}`;
  const label = textWidth(LABEL) + 2 * PADDING;
  const box = textWidth(value) + 2 * PADDING;
  const title = `${LABEL}: ${value}`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${label + box}" height="20" role="img" aria-label="${title}">`,
    `  <title>${title}</title>`,
    `  <rect width="${label}" height="20" fill="#555"/>`,
    `  <rect x="${label}" width="${box}" height="20" fill="${color(tally)}"/>`,
    '  <g fill="#fff" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle">',
    `    ${words(LABEL, 0, label)}`,
    `    ${words(value, label, box)}`,
    '  </g>',
    '</svg>',
    '',
  ].join('\n');
}

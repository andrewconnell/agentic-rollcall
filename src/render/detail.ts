// A scanner's own detail as markdown. Its text is not trusted: this file
// shortens it, escapes it and checks where each link goes.
import type { DetailBlock, DetailCell } from '../types.ts';
import { cell, inline, link, shorten, webUrl } from './markdown.ts';

function text(value: string): string {
  return inline(shorten(value));
}

function tableCell(value: DetailCell): string {
  if (typeof value === 'string') return cell(shorten(value));
  return value
    .filter(({ url }) => webUrl(url) !== null)
    .map(({ label, url }) => link(label, url))
    .join(', ');
}

function tableRow(cells: string[]): string {
  return `| ${cells.join(' | ')} |`;
}

function blockLines(block: DetailBlock): string[] {
  if (block.kind === 'note') return [text(block.text)];
  const heading = [`#### ${text(block.heading)}`, ''];
  if (block.kind === 'table') {
    return [
      ...heading,
      tableRow(block.columns.map(tableCell)),
      tableRow(block.columns.map(() => '---')),
      ...block.rows.map((cells) => tableRow(cells.map(tableCell))),
    ];
  }
  return [...heading, ...block.items.flatMap(({ severity, message, resolution }) => [
    `- **${text(severity)}:** ${text(message)}`,
    ...(resolution === '' ? [] : [`  - What to do: ${text(resolution)}`]),
  ])];
}

/** The blocks with a blank line between them; '' for none. */
export function detailMarkdown(blocks: DetailBlock[]): string {
  return blocks.map((block) => blockLines(block).join('\n')).join('\n\n');
}
